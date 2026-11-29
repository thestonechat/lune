/**
 * The pitch deck's numbers, counted in the production database. Read-only: one `begin read only` transaction.
 *
 *   bun design/pitch/stats.ts            prints them as one JSON object
 *   bun design/pitch/stats.ts --write    also puts them into the decks (the <script id="stats"> of each index.html)
 *   bun design/pitch/stats.ts --all      counts our own test accounts too, and says so in `scope`
 *
 * Run from anywhere. Which accounts were counted goes to stderr, names only. The database is the DATABASE_URL of
 * .env.prod, read from the file: Bun loads the root .env by itself, and that one is the local database.
 * One number is read from the chain (SOLANA_RPC_URL of the same file): see `redTeamGotThrough`.
 */
import { parseEnv } from "node:util";
// The driver @lune/db uses. It is installed in that package only, hence the path.
import postgres from "../../packages/db/node_modules/postgres";

/**
 * Accounts that are not users, by `users.display_name` (Postgres regex, case-insensitive).
 *   "Smoke Test", "Phone First"   packages/core/scripts/api-smoke.ts (agent-smoke.ts and compromised-agent.ts act on its wallets)
 *   "Prod check 1234"             the passkey check after a deploy
 *   "Cache test"                  the extension's cache check
 *   "Pitch Shots"                 the account behind the deck's screenshots
 */
const TEST_USERS = "^(smoke test|phone first|prod check \\d+|cache test|pitch shots)$";

/** Where apps/web/src/server/scripts/compromised-agent.ts sends what it tries to steal (its `ATTACKER`). Nobody holds the key. */
const ATTACKER = "F9ZaWorBypymnUaVuEx517TXjU8BNWKKSZoL7B3s8ryA";

const DECKS = ["design/pitch/index.html", "apps/web/public/pitch/index.html"];
const STATS_TAG = /(<script\b[^>]*\bid="stats"[^>]*>)[\s\S]*?(<\/script>)/;

type Account = { name: string; accounts: number; test: boolean };
type Counts = {
  wallets: number;
  aiTransactions: number;
  ownerTransactions: number;
  swaps: number;
  ruleRuns: number;
  activeRules: number;
  refusedAi: number;
  refusedByChain: number;
  chatMessages: number;
  volumeUsd: number;
  redTeamRefused: number;
  redTeamGotThrough: number;
};

const root = new URL("../../", import.meta.url);
const all = process.argv.includes("--all");
const { DATABASE_URL: url, SOLANA_RPC_URL: rpcUrl } = parseEnv(await Bun.file(new URL(".env.prod", root)).text());
if (!url || !rpcUrl) throw new Error("DATABASE_URL and SOLANA_RPC_URL must be set in .env.prod");

// Supabase's transaction pooler: no prepared statements, no pipelining (as in packages/db/src/index.ts).
const sql = postgres(url, { prepare: false, max_pipeline: 1, max: 1, connect_timeout: 10 });

const { accounts, counts } = await sql.begin("read only", async (tx) => {
  const accounts = await tx<Account[]>`
    select display_name as name, count(*)::int as accounts, display_name ~* ${TEST_USERS} as test
    from users
    group by display_name
    order by min(created_at)`;

  const [counts] = await tx<Counts[]>`
    with counted as (
      select id from users where ${all} or display_name !~* ${TEST_USERS}
    ),
    -- Transactions the network confirmed. \`signer\` is the key that signed for the wallet: the AI's, an owner's
    -- (device key or passkey) or the server's (creating the account, the welcome grant).
    landed as (
      select t.* from transactions t join counted on counted.id = t.user_id where t.status in ('confirmed', 'finalized')
    )
    select
      -- Users whose smart account exists on-chain. A user has one.
      (select count(*) from wallets w join counted on counted.id = w.user_id where w.status = 'active')::int as "wallets",

      -- Signed by the AI key alone, no owner involved: payments to saved contacts, swaps, what automation rules did.
      (select count(*) from landed where signer = 'ai_agent')::int as "aiTransactions",

      -- Signed by an owner: payments, swaps, changing the AI's allowance, adding a device.
      (select count(*) from landed where signer = 'owner')::int as "ownerTransactions",

      -- Swaps, whoever signed (also part of the two counts above).
      (select count(*) from landed where kind = 'swap')::int as "swaps",

      -- Times a rule did its job: a buy, a sale, a payment, or the daily brief posted to the chat.
      -- Not counted: runs with nothing to do (price not reached, allowance used up) and runs that failed.
      (select count(*) from automation_runs r join counted on counted.id = r.user_id where r.status = 'ok')::int as "ruleRuns",

      -- Rules running now. Paused, ended and not yet approved ones are not counted.
      (select count(*) from automation_rules r join counted on counted.id = r.user_id where r.status = 'active')::int as "activeRules",

      -- Everything the AI tried and could not do by itself:
      --   every \`ai.blocked\` event (refused on-chain, or by the network's dry run before sending), plus
      --   the payments and swaps the server would not let the AI key sign (not a saved contact, over the allowance,
      --   a token it may not sell) and sent to the owner to approve instead.
      -- Not on record, so not counted: what a rule was refused while running unattended, and payments over the balance.
      ((select count(*) from events e join counted on counted.id = e.user_id where e.type = 'ai.blocked')
        + (select count(*) from approvals a join counted on counted.id = a.user_id
            where a.kind in ('payment', 'swap') and a.requested_via in ('chat', 'system')))::int as "refusedAi",

      -- The part of refusedAi with an explorer link: the AI key signed, the transaction landed, the wallet's program
      -- rejected it (over the daily cap, or a transfer the key is not allowed to make).
      (select count(*) from events e join counted on counted.id = e.user_id
        where e.type = 'ai.blocked' and e.payload ->> 'blockedBy' = 'chain')::int as "refusedByChain",

      -- Messages people wrote or said to Ask Lune. What a rule posts there (the daily brief) carries \`rule\`.
      (select count(*) from agent_events e
        join conversations c on c.id = e.conversation_id
        join counted on counted.id = c.user_id
        where e.type = 'user_message' and not e.payload ? 'rule')::int as "chatMessages",

      -- Test dollars (tUSD, a devnet token priced as USDC: not real money) moved by confirmed payments and swaps:
      -- the dollar side of each. A move with no dollar side (tSOL sent, tSOL for tETH) has no price on record
      -- and counts as 0. The welcome grant is not counted.
      (select coalesce(round(sum(case
          when sold.is_default then t.amount / power(10::numeric, sold.decimals)
          when bought.is_default then t.bought_amount / power(10::numeric, bought.decimals)
        end), 2), 0)
        from landed t
        join tokens sold on sold.id = t.token_id
        left join tokens bought on bought.id = t.bought_token_id
        where t.kind in ('transfer', 'swap'))::float8 as "volumeUsd",

      -- The next two are about the test accounts only, with or without --all: our own attacks on our own wallets.
      -- Refused on-chain, counted as in refusedByChain: the stolen-key script (the AI key used directly, no server
      -- in the way) and the smoke's payment to a stranger for more than the whole daily cap.
      (select count(*) from events e join users u on u.id = e.user_id
        where u.display_name ~* ${TEST_USERS} and e.type = 'ai.blocked' and e.payload ->> 'blockedBy' = 'chain')::int as "redTeamRefused",

      -- Not refused, as far as the database can tell: a confirmed payment by the AI key to an address that is not a
      -- saved contact. The server lets the AI key try one only when it is over the whole cap. What the stolen-key
      -- script got through is not on record here and is added from the chain below.
      (select count(*) from transactions t join users u on u.id = t.user_id
        where u.display_name ~* ${TEST_USERS} and t.signer = 'ai_agent' and t.kind = 'transfer'
          and t.status in ('confirmed', 'finalized') and t.contact_id is null)::int as "redTeamGotThrough"`;

  if (!counts) throw new Error("The stats query returned nothing");
  return { accounts, counts };
});
await sql.end();

// The stolen-key script records only what was refused: when a transfer goes through it stops with "NOT BLOCKED".
// So this part comes from the chain: every transaction that names its attacker address (the newest 1000) and succeeded.
const reply = await fetch(rpcUrl, {
  method: "POST",
  headers: { "content-type": "application/json" },
  body: JSON.stringify({ jsonrpc: "2.0", id: 1, method: "getSignaturesForAddress", params: [ATTACKER] }),
  signal: AbortSignal.timeout(15_000),
});
const { result: attempts } = (await reply.json()) as { result?: { err: unknown }[] };
if (!attempts) throw new Error("The RPC did not list the attacker address's transactions");
const stolen = attempts.filter((attempt) => attempt.err === null).length;

const stats = {
  asOf: `${new Date(Date.now() + 4 * 3_600_000).toISOString().slice(0, 19)}+04:00`, // Tbilisi time (UTC+4 all year)
  scope: all
    ? "every account on lune.money since launch, our own test and smoke runs included"
    : "real users on lune.money since launch, test and smoke accounts excluded",
  ...counts,
  redTeamGotThrough: counts.redTeamGotThrough + stolen,
};
const json = JSON.stringify(stats, null, 2);
console.log(json);

const names = (test: boolean) =>
  accounts
    .filter((account) => account.test === test)
    .map((account) => (account.accounts > 1 ? `${account.name} ×${account.accounts}` : account.name))
    .join(", ") || "none";
console.error(`users: ${names(false)}\ntest accounts, ${all ? "counted too" : "left out"}: ${names(true)}`);

if (process.argv.includes("--write")) {
  for (const deck of DECKS) {
    const file = Bun.file(new URL(deck, root));
    const html = (await file.exists()) ? await file.text() : null;
    if (html === null) console.error(`${deck}: not there yet, skipped`);
    else if (!STATS_TAG.test(html)) console.error(`${deck}: has no <script id="stats">, skipped`);
    else {
      await Bun.write(file, html.replace(STATS_TAG, (_tag, open: string, close: string) => `${open}\n${json}\n${close}`));
      console.error(`${deck}: updated`);
    }
  }
}
