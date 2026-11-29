# Lune

**Lune is agent-first: the first wallet you can actually trust an AI agent with, without having to approve every one of its actions.**

**Live:** https://lune.money · on a phone, open it and add it to the Home Screen · [Chrome extension](#the-chrome-extension) · built at Hack Days Georgia 2026

Lune is a self-custody Solana wallet built around its agent. The agent gets an allowance, not your keys: a daily limit
written into a smart account on Solana. Inside it the agent buys, sells and pays on its own. Anything beyond it waits
for you and your passkey. The security exists so the agent can act freely.

Around the agent it is a complete wallet (send, receive, swap, contacts, activity), on the phone and in the browser.
Creating one takes Face ID and no seed phrase, and it starts with 200 test dollars.

## What the agent can do

- **Chat**, typed or as a voice message, in English or Georgian. One conversation, on the phone and in the extension's side panel.
- **Explain the market.** "Why did SOL move today?" gets live prices, a chart, buy and sell flows, and news with sources. It explains what happened and gives no advice.
- **Buy, sell and swap any pair**, by name: "buy 10 dollars of SOL", "sell half", "swap my SOL for ETH".
- **Pay your contacts**: "send Nika 20".
- **Run rules overnight**: buy on a schedule (DCA), buy or sell when a price is reached (take-profit, stop-loss), pay a contact regularly. You approve a rule once, then it runs with nobody there.
- **Morning brief**: say "brief me every morning at 8" and the brief is waiting in the chat, with numbers read from the wallet and the chain.
- **Explain before you sign**: whatever needs you shows its simulated result first, down to the exact balance changes.

## Why you can let it

| Guarantee | Enforced by |
|---|---|
| The agent's key spends at most your daily limit (50 tUSD a day by default) | Solana: Swig smart account, `TokenRecurringLimit` |
| What the agent sells (tSOL, tBTC, tETH) can go to one place, Lune's swap counterparty. No other address, no burn | Solana: Swig `TokenDestinationLimit` |
| The agent's key cannot move any other token, raise its limit, add a key or change a role | Solana: the agent's Swig role |
| On its own the agent pays only contacts you saved. Saving one takes your signature, and the agent has no tool that adds one | Lune's server |
| Everything else (over the limit, a new recipient, a new rule, a new device) is signed by you: a passkey with Face ID on the phone, the extension's key behind a password or Touch ID. No seed phrase | Your devices |

On-chain proof from our test runs, on Solana's test network:

| What was tried | Result | Transaction |
|---|---|---|
| The agent's key buys tSOL with 10 tUSD (0.01 tUSD fee to the treasury) | confirmed | [2BaKkJo6…](https://explorer.solana.com/tx/2BaKkJo6qkAgF8ibJLf5LJYDUNWEE9aNBXR8hn3ewaZ1cDV5JahtzFtpgEdLbJkvyMohQhMWmAVDMVeUtA6RcjQP?cluster=devnet) |
| The agent's key sells tSOL for tUSD | confirmed | [2k72CsGu…](https://explorer.solana.com/tx/2k72CsGu9hF1Svuv1wDRXN3D7bvawSWNXqtDtWrCZSYSj7vvJ9YmAGbV3BC5r2YP3r8SUdSnWYUj6rCdQp57hEDT?cluster=devnet) |
| The agent's key pays a saved contact 10 tUSD | confirmed | [3j1SKNyb…](https://explorer.solana.com/tx/3j1SKNybN6TRsxSBu6YJW7cWVqD61kZkpNK2cc2wsc8QPWc4Csd5P3qMVPUSqQQpE9jzCv782GaueP4dwUydUxh7?cluster=devnet) |
| The agent's key tries to pay 60 tUSD against a limit of 50 a day | **refused by the chain** (the limit shows as `InsufficientFunds`) | [2rEpZQem…](https://explorer.solana.com/tx/2rEpZQemAgfxhbXj48c9t1WGgBXjHqSTKwVxbSkMope5sQj41VjHSQNHo2trL7w2KTAQVuEHGMEHpFo2DGh7uneL?cluster=devnet) |
| A stolen agent key sends the wallet's tSOL to an attacker | **refused by the chain** (Swig error `3006`) | [4GT434P8…](https://explorer.solana.com/tx/4GT434P8PwxvhndJKm62GQpMpw2kG4hm5BkwTc8fCkKNMATMJm27sjmyn96fXLKPdcuaj6QfMicSMBm3qC6MK8YR?cluster=devnet) |

The last one is `apps/web/src/server/scripts/compromised-agent.ts`: it takes a wallet's agent key, skips every server
check, and tries to send everything to an attacker's address.

The worst case, plainly: whoever steals the agent's key, or takes over our server, can spend up to the daily limit per
day until you lower it. They cannot send your SOL, BTC or ETH to themselves, and they cannot reach the rest of the wallet.

## The Chrome extension

A full wallet in the browser: a popup, and "Ask Lune" in the side panel.

- **Select to save.** Select a wallet address on any page and a chip appears beside it. Open it and Lune suggests the contact's name from the text around the address. The address is never sent to the model, and a name is suggested only if it stands on the page. A lookalike of an address you already know gets a warning.
- **Touch ID.** A save or an approval is confirmed with Touch ID or the vault password. On a web page that happens in an extension frame the page cannot read.
- **QR linking.** "Add to phone" shows a QR code: the phone scans it, creates a passkey, and the extension signs it in as a second owner on-chain. It works the other way round too, with a code from the new device. Keys never move between devices.

## Business model

**0.1% of every swap**, in the token sold, paid to Lune's treasury inside the same transaction and shown before you
sign (`LUNE_FEE_BPS`). The buy above shows it: 10 tUSD sold, 0.01 tUSD to the treasury. On mainnet the same fee is
Jupiter's `platformFeeBps` on the route. Network fees are on Lune.

## Architecture

```mermaid
flowchart LR
  subgraph devices["Owner's devices"]
    pwa["Phone PWA<br/>passkey, Face ID"]
    ext["Chrome extension<br/>device key in an encrypted vault<br/>password or Touch ID"]
  end

  data["OpenRouter: model, Whisper<br/>Jupiter: prices, quotes<br/>news feeds, web search"]

  subgraph server["Lune server"]
    api["API<br/>prepare, sign, submit"]
    agent["Agent runtime<br/>tool loop, widgets, event stream"]
    cron["Rule runner<br/>every 15 min"]
    policy["Policy<br/>saved contacts only,<br/>asks the chain what the agent may do alone"]
    keys["Agent key per wallet (sealed)<br/>fee payer"]
    db[("Postgres<br/>Supabase")]
  end

  subgraph solana["Solana"]
    swig["Swig smart account<br/>owners: device key, passkeys<br/>agent role: daily limit,<br/>sells only to the swap"]
    bank["Swap counterparty<br/>fee treasury"]
  end

  pwa -->|"chat, signatures"| api
  ext -->|"chat, signatures"| api
  data -->|"model, prices, news"| agent
  api --> agent
  agent --> policy
  cron --> policy
  policy --> keys
  keys -->|"agent-signed, inside its role"| swig
  api -->|"owner-signed"| swig
  swig -->|"swap, one atomic transaction"| bank
  api --- db
  agent --- db
```

- **Owner keys stay on the owner's devices.** Every owner action is prepare (the server builds it), sign (the device), submit (the server sends it).
- **The server holds two keys**: one agent key per wallet, stored sealed, which can act only inside its on-chain role, and a fee payer that pays network fees and is no signer on any wallet.
- **The model never decides what is allowed.** `pay` and `swap` take names and amounts. The server asks the chain what the agent's key may still do (allowance left, sell permission), checks the contact list, and either executes or files an approval for the owner.
- **Rules** run from a scheduled job every 15 minutes through the same path.

### Stack

| | |
|---|---|
| Monorepo | Bun workspaces, Turborepo |
| Web app (PWA and API) | Next.js 16, React 19, Tailwind v4, TanStack Query, zustand, on Vercel |
| Extension | WXT (Manifest V3), React 19, Tailwind v4 |
| Chain | Solana, Swig smart accounts (`@swig-wallet/classic` 3.0), `@solana/web3.js`, SPL Token, Helius RPC |
| Owner keys | Passkeys (WebAuthn, secp256r1) on the phone, an ed25519 device key in the extension's encrypted vault |
| Database | Postgres on Supabase (server-only, RLS with no policies), Drizzle, Realtime Broadcast |
| Agent | Own runtime in `packages/agent`, models through OpenRouter (Qwen 3.8 27B), Whisper for voice |
| Market data | Jupiter (prices, charts, flows, swap quotes), DexScreener and CoinGecko as fallbacks, news feeds, web search |

## Honest limits

- **Test tokens at mainnet prices.** Lune runs on Solana's test network. Balances are Lune test tokens (tUSD, tSOL, tBTC, tETH, tJUP, tBONK): real SPL tokens, every transaction on-chain, no value. They trade at Jupiter's live mainnet price. Jupiter routes only on mainnet, so Lune's own account is the other side of every swap.
- **Contacts are enforced by our server.** On-chain, the agent's key could send tUSD to any address inside the daily limit. So for a stolen key the promise is the limit, and "saved contacts only" holds as long as the server does.
- **Three sell tokens on-chain.** The agent sells tSOL, tBTC and tETH on its own. That is how many fit into the single passkey-signed instruction that writes its role. Selling tJUP or tBONK asks for your signature.
- **A stolen key can still push tokens into the swap.** It can send those three tokens to the swap counterparty, even unpaid. They end up with Lune, out of the thief's reach; returning them automatically is not built.
- **No off switch in the app yet.** You can lower the agent's limit at any time. Removing its key altogether is an owner action the smart account supports, with no button for it so far.
- **Mainnet is not built.** Jupiter routes through the smart account, real slippage, and the agent's sell permission there still need design (`PLAN.md` §6b).
- **No recovery yet if every key is lost.** A passkey syncs through iCloud or Google and any device that owns the wallet can let a new one in, but there is no social recovery.

## Run it locally

You need Bun 1.3, the Supabase CLI with Docker, a Helius devnet RPC URL, an OpenRouter key and Chrome.

```sh
bun install
cp .env.example .env      # fill it in, see the table
bun run db:start          # local Supabase: applies supabase/migrations and the seed
bun run db:status         # prints the local URLs and keys for .env
bun run bank              # the devnet bank: fee payer, swap counterparty, test-token mints, treasury (keys in .keys/)
bun run check-env         # checks RPC, keys, Supabase and OpenRouter without printing a secret
bun run dev               # web app on :3000, extension dev build on :3001
```

| Variable | What it is |
|---|---|
| `SOLANA_RPC_URL`, `SOLANA_NETWORK` | Helius devnet RPC, `devnet` |
| `TUSD_MINT` | the test dollar's mint |
| `FEE_PAYER_SECRET_KEY` | JSON byte array. Pays fees and rent and is the swap counterparty. Locally: the contents of `.keys/bank.json` |
| `AI_KEY_ENCRYPTION_KEY` | `openssl rand -base64 32`. Seals each wallet's agent key before it is stored |
| `DEMO_GRANT_TUSD` | test dollars a new wallet receives (200). Keep it above the daily limit |
| `LUNE_FEE_BPS`, `LUNE_TREASURY_ADDRESS` | the swap fee (10 = 0.1%) and the wallet it is paid to |
| `DATABASE_URL`, `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_ANON_KEY`, `SUPABASE_SERVICE_ROLE_KEY` | from `bun run db:status` |
| `OPENROUTER_API_KEY`, `AI_MODEL`, `AI_PROVIDERS` | the agent's model and the provider order |
| `NAME_SUGGEST_MODEL`, `NAME_SUGGEST_PROVIDERS` | optional: the fast model behind select-to-save names |
| `NEXT_PUBLIC_APP_URL` | the app's origin. Passkeys are bound to it |
| `CRON_SECRET` | `openssl rand -hex 24`. The rule runner answers only to this bearer token |
| `JUPITER_API_KEY` | optional. Without it the keyless, rate-limited API is used |

- **Your own bank.** The seeded token rows name our test mints, whose stock our bank holds. `bun run bank` issues yours and prints them with the treasury's address: put those into `TUSD_MINT`, `LUNE_TREASURY_ADDRESS` and the devnet rows of the `tokens` table. The bank needs test SOL from [faucet.solana.com](https://faucet.solana.com).
- **Passkeys** need a secure origin: `localhost` works in a desktop browser, a phone needs HTTPS.
- **Rules** run when the runner is called: `curl -H "Authorization: Bearer $CRON_SECRET" http://localhost:3000/api/cron/automations`.

### The extension

```sh
cd apps/extension
bun run build                                        # for http://localhost:3000 → .output/chrome-mv3
WXT_APP_URL=https://lune.money bun run build         # for the live site       → .output/chrome-mv3-lune.money
```

Then `chrome://extensions` → Developer mode → Load unpacked → that folder.

### Checks

```sh
bun run typecheck
bun run --filter @lune/agent test         # the agent's unit tests
cd packages/core && bun run spike         # the chain layer end to end, with explorer links
cd packages/core && bun run api-smoke     # every API flow over HTTP, against the running app
cd apps/web && bun --env-file=../../.env src/server/scripts/compromised-agent.ts <wallet address>   # the stolen-key test
```

## Repo layout

```
apps/web/          Next.js PWA and API: routes in src/app/api, server logic in src/server, the stolen-key script in src/server/scripts
apps/extension/    WXT extension: popup wallet, side-panel chat, select-to-save content script
packages/core/     API contracts (zod), the Solana and Swig chain layer, model routing, scripts (bank, spike, api-smoke)
packages/agent/    the agent runtime: loop, tools, widgets, event stream, voice
packages/db/       Drizzle client and the schema read from the migrations
packages/ui/       theme, chat and wallet components shared by both apps
supabase/          SQL migrations (the source of truth) and the seed
design/            brand, icons, pitch deck
PLAN.md            design decisions, on-chain details, demo script, Q&A
```
