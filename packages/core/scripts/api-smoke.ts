/**
 * Smoke test of the server API over HTTP, against a running `next dev` and devnet. Plays both devices:
 * the extension (an ed25519 device key) and the phone (a software WebAuthn authenticator).
 *
 *   bun run api-smoke            (in packages/core; the web app must be running)
 *
 * Covers: onboarding with a device key and with a passkey, sign-in with both, wallet / allowance / activity,
 * contacts with owner confirmation, the AI's side (pay, swap, ask for a rule: apps/web/src/server/scripts/agent-smoke.ts
 * calls the agent's wallet as its tools do), approvals (prepare → sign → submit, reject), the rule runner (a rule
 * that buys, one that sells), the owner's own Send and Swap with each kind of key, any token for any other
 * (balances and Lune's fee checked on the chain itself), pairing a
 * phone, the stolen-AI-key demo, "I already have Lune": a new extension and a new phone each ask to join a wallet
 * (let in, rejected, expired, replayed, limited), and the daily brief: a rule whose run is the agent itself, writing
 * into the chat (the one step that needs the model: OPENROUTER_API_KEY). Creates two wallets; prints what the run
 * cost in SOL. Needs CRON_SECRET in .env, the same one the web app was started with.
 */
import { SQL } from "bun";
import { createECDH, createHash, createPrivateKey, randomBytes, sign } from "node:crypto";
import { Keypair, PublicKey } from "@solana/web3.js";
import type {
  ActivityPage,
  Allowance,
  Approval,
  Contact,
  DeviceChallenge,
  Join,
  JoinAccepted,
  JoinCreated,
  JoinPasskeyOptions,
  JoinStatus,
  LookalikeCheck,
  Me,
  OnboardingResponse,
  OwnerSignature,
  OwnerSigner,
  OwnerSignRequest,
  Pairing,
  PairingClaimed,
  PairingClaimOptions,
  PairingClaimStatus,
  PairingCreated,
  PasskeyAssertion,
  PasskeyOptionsResponse,
  PasskeyRegistration,
  Rule,
  RuleRun,
  SaveContactResponse,
  Session,
  SessionToken,
  SwapQuote,
  SwapToken,
  WalletOverview,
} from "../src/contracts";
import { formatJoinCode, formatUnits, ownerConfirmationMessage, parseUnits, TIMEZONE_HEADER, UNNAMED_OWNER } from "../src/contracts";
import { chainContext, DEVNET_TREASURY, getBalance, sendTokens, slotMs, toSlots } from "../src/solana";
import { asSolanaAddress } from "../src/types";

const origin = new URL(process.env.NEXT_PUBLIC_APP_URL ?? "http://localhost:3000");
const base = process.env.API_URL ?? origin.origin;
const sha256 = (data: Uint8Array | string) => createHash("sha256").update(data).digest();

// ── HTTP ─────────────────────────────────────────────────────────────────────

type Options = { token?: string; body?: unknown; timezone?: string };
async function call(method: string, path: string, { token, body, timezone }: Options = {}): Promise<{ status: number; data: unknown }> {
  const response = await fetch(base + path, {
    method,
    headers: { ...(token ? { authorization: `Bearer ${token}` } : {}), ...(timezone ? { [TIMEZONE_HEADER]: timezone } : {}), ...(body === undefined ? {} : { "content-type": "application/json" }) },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  const text = await response.text();
  return { status: response.status, data: text && response.headers.get("content-type")?.includes("json") ? JSON.parse(text) : null };
}
/** A call that must succeed. The response type is the contract's; the server is what is being tested. */
async function ok<T>(method: string, path: string, options?: Options): Promise<T> {
  const { status, data } = await call(method, path, options);
  if (status >= 300) throw new Error(`${method} ${path} → ${status} ${JSON.stringify(data)}`);
  return data as T;
}
let checks = 0;
function check(condition: unknown, label: string): asserts condition {
  if (!condition) throw new Error(`FAILED: ${label}`);
  checks++;
  console.log(`  ok   ${label}`);
}
async function refuses(status: number, label: string, method: string, path: string, options?: Options) {
  const result = await call(method, path, options);
  check(result.status === status, `${label} → ${status}${result.status === status ? "" : ` (got ${result.status} ${JSON.stringify(result.data)})`}`);
}
const step = (title: string) => console.log(`\n${title}`);

// ── The two kinds of owner device ────────────────────────────────────────────

/** The extension: an ed25519 key that signs raw bytes. */
function newDevice() {
  const keypair = Keypair.generate();
  const key = createPrivateKey({
    key: Buffer.concat([Buffer.from("302e020100300506032b657004220420", "hex"), keypair.secretKey.subarray(0, 32)]), // PKCS#8 wrapper + seed
    format: "der",
    type: "pkcs8",
  });
  const publicKey = keypair.publicKey.toBase58();
  return { ref: { type: "device", publicKey } as OwnerSigner, publicKey, sign: (bytes: Uint8Array) => sign(null, bytes, key).toString("base64") };
}

/** What Chrome adds to clientDataJSON at random, so that nobody compares it against a template. */
const CHROME_EXTRA = { other_keys_can_be_added_here: "do not compare clientDataJSON against a template. See https://goo.gl/yabPex" };

/**
 * The phone: a software authenticator that answers like `navigator.credentials.create()` / `.get()`. `extra` = what its
 * browser adds to clientDataJSON. `synced` = a passkey its platform backs up (iCloud Keychain): it says so in its flags,
 * and the owner's other browsers have it too (`inBrowser`).
 */
function newPasskey(extra: Record<string, string> = {}, synced = false) {
  const curve = createECDH("prime256v1");
  curve.generateKeys();
  const point = curve.getPublicKey().subarray(1); // x ‖ y
  const [x, y] = [point.subarray(0, 32), point.subarray(32)];
  const key = createPrivateKey({ key: { kty: "EC", crv: "P-256", d: curve.getPrivateKey().toString("base64url"), x: x.toString("base64url"), y: y.toString("base64url") }, format: "jwk" });
  const credentialId = randomBytes(16);
  const id = credentialId.toString("base64url");
  const ref = { type: "passkey", credentialId: id } as OwnerSigner;
  // rpIdHash ‖ flags ‖ signature counter. 0x18 = backup eligible + backed up.
  const authenticatorData = (flags: number) => Buffer.concat([sha256(origin.hostname), Buffer.from([flags | (synced ? 0x18 : 0)]), Buffer.alloc(4)]);

  /** The passkey as one browser presents it. */
  function inBrowser(extra: Record<string, string>) {
    const clientData = (type: string, challenge: string) => Buffer.from(JSON.stringify({ type, challenge, origin: origin.origin, crossOrigin: false, ...extra }));

    function register(challenge: string): PasskeyRegistration {
      // COSE key: { 1: 2 (EC2), 3: -7 (ES256), -1: 1 (P-256), -2: x, -3: y }
      const coseKey = Buffer.concat([Buffer.from("a5010203262001215820", "hex"), x, Buffer.from("225820", "hex"), y]);
      // flags 0x45: user present + user verified + attested credential data follows (aaguid ‖ id length ‖ id ‖ COSE key)
      const authData = Buffer.concat([authenticatorData(0x45), Buffer.alloc(16), Buffer.from([0, credentialId.length]), credentialId, coseKey]);
      // CBOR { "fmt": "none", "attStmt": {}, "authData": bytes }
      const attestationObject = Buffer.concat([Buffer.from("a363666d74646e6f6e656761747453746d74a068617574684461746158", "hex"), Buffer.from([authData.length]), authData]);
      return {
        id,
        rawId: id,
        type: "public-key",
        response: { clientDataJSON: clientData("webauthn.create", challenge).toString("base64url"), attestationObject: attestationObject.toString("base64url"), transports: ["internal"] },
      };
    }
    function assert(challenge: string): PasskeyAssertion {
      const clientDataJSON = clientData("webauthn.get", challenge);
      const data = authenticatorData(0x05); // user present + verified
      const signature = sign("sha256", Buffer.concat([data, sha256(clientDataJSON)]), key); // DER, like a browser
      return {
        id,
        rawId: id,
        type: "public-key",
        response: { clientDataJSON: clientDataJSON.toString("base64url"), authenticatorData: data.toString("base64url"), signature: signature.toString("base64url") },
      };
    }
    return { ref, register, assert };
  }
  return { ...inBrowser(extra), inBrowser };
}
type Device = ReturnType<typeof newDevice>;
type Passkey = ReturnType<ReturnType<typeof newPasskey>["inBrowser"]>;

/** prepare → sign with the owner key → the signature for submit. */
async function signApproval(token: string, id: string, owner: Device | Passkey): Promise<OwnerSignature> {
  const request = await ok<OwnerSignRequest>("POST", `/api/approvals/${id}/prepare`, { token, body: { signer: owner.ref } });
  if (request.type === "device" && "sign" in owner) return { type: "device", id, signature: owner.sign(Buffer.from(request.message, "base64")) };
  if (request.type === "passkey" && "assert" in owner) return { type: "passkey", id, assertion: owner.assert(request.options.challenge) };
  throw new Error(`prepare answered for a ${request.type} key`);
}
const approve = async (token: string, id: string, owner: Device | Passkey) =>
  ok<Approval>("POST", `/api/approvals/${id}/submit`, { token, body: { signature: await signApproval(token, id, owner) } });

/** A device key shows that it is held: a fresh login challenge, signed. What signing in and asking to join both take. */
async function deviceProof({ publicKey, sign: signWith }: Device) {
  const { challenge } = await ok<DeviceChallenge>("POST", "/api/auth/device/challenge", { body: { publicKey } });
  return { publicKey, challenge, signature: signWith(Buffer.from(challenge)) };
}

/** An address that starts and ends like `address` but is a different one — what an address-poisoning attacker sends. */
function lookalikeOf(address: string): string {
  const value = BigInt(`0x${Buffer.from(new PublicKey(address).toBytes()).toString("hex")}`) + 58n ** 20n; // changes a digit in the middle
  return new PublicKey(Buffer.from(value.toString(16).padStart(64, "0"), "hex")).toBase58();
}

// ── Flows ────────────────────────────────────────────────────────────────────

const sql = new SQL(process.env.DATABASE_URL ?? "");
const webApp = `${import.meta.dir}/../../../apps/web`;
if (!process.env.CRON_SECRET) throw new Error("Set CRON_SECRET in .env (and restart the web app): the rule runner answers to nothing else.");
const tusd = (amount: number) => String(amount * 1_000_000);
const ctx = chainContext();
const treasury = process.env.LUNE_TREASURY_ADDRESS ?? DEVNET_TREASURY;
/** Lune's fee on a swap that sells `amount`. */
const feeOn = (amount: string) => (BigInt(amount) * BigInt(process.env.LUNE_FEE_BPS ?? 10)) / 10_000n;
/** A balance as the chain has it, not as the server says. */
const onChain = (holder: string, mint: string) => getBalance(ctx, asSolanaAddress(holder), asSolanaAddress(mint));
const feePayerSol = () => ctx.connection.getBalance(ctx.feePayer.publicKey);
const solAtStart = await feePayerSol();
const warned = (approval: Approval) => approval.simulation?.warnings.map((warning) => warning.code) ?? [];
/** The owner's Swap button: a quote, then the approval made from it. */
async function requestSwap(token: string, inputMint: string, outputMint: string, amount: string) {
  const quote = await ok<SwapQuote>("POST", "/api/swap/quote", { token, body: { inputMint, outputMint, amount } });
  return { quote, approval: await ok<Approval>("POST", "/api/swap", { token, body: { quoteId: quote.quoteId } }) };
}

step("1. Extension onboarding (device key)");
await sql`delete from rate_limits where key like 'onboarding:%'`; // every run asks from the same address
await refuses(401, "no session", "GET", "/api/me");
await refuses(400, "malformed onboarding body", "POST", "/api/onboarding", { body: { displayName: "" } });
const device = newDevice();
// A wallet costs the bank an account and a grant: it is opened only for a key shown to be held, and for plain text.
await refuses(400, "a wallet for a key with no proof that it is held", "POST", "/api/onboarding", { body: { displayName: "Smoke Test", owner: { type: "device", publicKey: device.publicKey }, label: "Arc extension" } });
await refuses(401, "a wallet for a key, with a proof signed by another", "POST", "/api/onboarding", {
  body: { displayName: "Smoke Test", owner: { type: "device", ...(await deviceProof(newDevice())), publicKey: device.publicKey }, label: "Arc extension" },
});
await refuses(400, "a name that is not plain text", "POST", "/api/onboarding", { body: { displayName: "Smoke\u0000Test", owner: { type: "device", ...(await deviceProof(device)) }, label: "Arc extension" } });
await refuses(400, "a first allowance of nothing", "POST", "/api/onboarding", { body: { displayName: "Smoke Test", owner: { type: "device", ...(await deviceProof(device)) }, label: "Arc extension", periodLimit: "0" } });
const onboarded = await ok<OnboardingResponse>("POST", "/api/onboarding", {
  timezone: "Europe/Berlin",
  body: { displayName: "Smoke Test", owner: { type: "device", ...(await deviceProof(device)) }, label: "Arc extension" },
});
const extension = onboarded.session.token;
const clock = async () => (await sql`select timezone from users where id = ${onboarded.me.user.id}`)[0]?.timezone;
check((await clock()) === "Europe/Berlin", "the user's clock is the device's (Europe/Berlin), not the default");
check(onboarded.session.session.kind === "extension", "session of kind extension");
check(onboarded.me.wallet.status === "active" && onboarded.me.signers.length === 2, `wallet ${onboarded.me.wallet.vaultAddress} with owner + AI key`);
check(onboarded.approval.payload.kind === "update_allowance" && onboarded.approval.status === "pending", "default allowance approval is pending");
check((await ok<Allowance | null>("GET", "/api/allowance", { token: extension })) === null, "no allowance before the owner signs");
await refuses(409, "second wallet for the same key", "POST", "/api/onboarding", { body: { displayName: "Again", owner: { type: "device", ...(await deviceProof(device)) }, label: "x" } });
// The day's wallets are counted. With all of them given out the next key is turned away before the bank pays for anything.
await sql`update rate_limits set count = 1000000 where key = 'onboarding:all'`;
await refuses(429, "a new wallet once today's are all given out", "POST", "/api/onboarding", { body: { displayName: "One Too Many", owner: { type: "device", ...(await deviceProof(newDevice())) }, label: "x" } });
await sql`delete from rate_limits where key like 'onboarding:%'`;
await refuses(409, "submit without prepare", "POST", `/api/approvals/${onboarded.approval.id}/submit`, {
  token: extension,
  body: { signature: { type: "device", id: onboarded.approval.id, signature: device.sign(Buffer.from("x")) } },
});

step("2. Owner signs the first allowance (device key, on-chain)");
const granted = await approve(extension, onboarded.approval.id, device);
check(granted.status === "executed" && granted.signature, `allowance set on-chain: ${granted.explorerUrl}`);
const allowance = await ok<Allowance | null>("GET", "/api/allowance", { token: extension });
check(allowance?.periodLimit === tusd(50) && allowance.remaining === tusd(50), "allowance 50/day, all of it remaining (read from chain)");
const overview = await ok<WalletOverview>("GET", "/api/wallet", { token: extension });
check(BigInt(overview.balance.amount) > BigInt(tusd(50)), `demo balance ${overview.balance.amount} is above the cap`);
const me = await ok<Me>("GET", "/api/me", { token: extension });
check(me.signers.every((signer) => signer.state === "active"), "owner and AI key are active");
await refuses(409, "approving twice", "POST", `/api/approvals/${onboarded.approval.id}/prepare`, { token: extension, body: { signer: device.ref } });

step("3. Contacts: lookalike check, save, owner confirmation");
const mom = Keypair.generate().publicKey.toBase58();
check((await ok<LookalikeCheck>("POST", "/api/contacts/check", { token: extension, body: { address: mom } })).verdict === "new", "unknown address is new");
// A save the owner backs out of confirming is not a saved address: it still reads as new, and can be saved again.
const saveUnconfirmed = () => ok<SaveContactResponse>("POST", "/api/contacts", { token: extension, body: { name: "Mom?", address: mom, source: "extension" } });
const leftWaiting = await saveUnconfirmed();
const unconfirmed = await Promise.all([mom, lookalikeOf(mom)].map((address) => ok<LookalikeCheck>("POST", "/api/contacts/check", { token: extension, body: { address } })));
check(unconfirmed.every((found) => found.verdict === "new"), "saved but not confirmed: still new, and nothing is a lookalike of it");
const replacing = await saveUnconfirmed();
check((await ok<Approval>("GET", `/api/approvals/${leftWaiting.approval.id}`, { token: extension })).status === "rejected" && replacing.approval.status === "pending", "saving it again replaces the request left waiting");
check((await ok<Approval>("POST", `/api/approvals/${replacing.approval.id}/reject`, { token: extension })).status === "rejected", "the owner backs out of confirming");
check((await ok<Contact[]>("GET", "/api/contacts", { token: extension })).length === 0, "…which leaves no contact behind");
const saved = await ok<SaveContactResponse>("POST", "/api/contacts", { token: extension, body: { name: "Mom", address: mom, source: "extension", sourceUrl: "https://example.com/chat" } });
check(saved.contact.addresses[0]?.allowlist === "pending_add" && saved.approval.payload.kind === "add_contact_address", "saved, waiting for confirmation");
const wrong = newDevice();
await ok<OwnerSignRequest>("POST", `/api/approvals/${saved.approval.id}/prepare`, { token: extension, body: { signer: device.ref } });
await refuses(401, "confirmation signed by another key", "POST", `/api/approvals/${saved.approval.id}/submit`, {
  token: extension,
  body: { signature: { type: "device", id: saved.approval.id, signature: wrong.sign(Buffer.from(ownerConfirmationMessage(saved.approval.id))) } },
});
await refuses(403, "prepare for a key that is not an owner", "POST", `/api/approvals/${saved.approval.id}/prepare`, { token: extension, body: { signer: wrong.ref } });
const confirmed = await approve(extension, saved.approval.id, device);
check(confirmed.status === "executed" && confirmed.signature === null, "confirmed with a device signature, no transaction");
let contacts = await ok<Contact[]>("GET", "/api/contacts", { token: extension });
check(contacts[0]?.addresses[0]?.allowlist === "active", "contact address is active");
check((await ok<LookalikeCheck>("POST", "/api/contacts/check", { token: extension, body: { address: mom } })).verdict === "known", "saved address is known");
const poisoned = await ok<LookalikeCheck>("POST", "/api/contacts/check", { token: extension, body: { address: lookalikeOf(mom) } });
check(poisoned.verdict === "lookalike" && poisoned.matches[0]?.contact?.name === "Mom", "lookalike of Mom's address is flagged");
await refuses(409, "saving the same address again", "POST", "/api/contacts", { token: extension, body: { name: "Mom", address: mom, source: "manual" } });

step("4. The AI's side: pay, swap, ask for a rule (AI key, on-chain)");
const stranger = Keypair.generate().publicKey.toBase58();
// The chat the AI is asked from: what it leaves for the owner is tied to this run.
const [conversation] = await sql`insert into conversations (user_id, channel) values (${me.user.id}, 'chat') returning id`;
const [run] = await sql`insert into agent_runs (conversation_id, user_id, input_text, model, status) values (${conversation.id}, ${me.user.id}, 'smoke test', 'none', 'completed') returning id`;
const vault = me.wallet.vaultAddress;
const tjup = (await ok<SwapToken[]>("GET", "/api/swap/tokens", { token: extension })).find((entry) => entry.token.symbol === "tJUP")?.token.mint;
check(tjup && (await sendTokens(ctx, ctx.feePayer, asSolanaAddress(vault), asSolanaAddress(tjup), 2_000_000n)).status === "confirmed", "2 tJUP arrive from the bank: a token the AI's role does not name");
const agent = Bun.spawn(["bun", "--env-file=../../.env", "src/server/scripts/agent-smoke.ts", me.user.id, conversation.id, saved.contact.id, mom, stranger], { cwd: webApp, stdout: "inherit", stderr: "inherit" });
check((await agent.exited) === 0, "the agent's wallet did what the policy says");

step("5. The owner decides what the AI asked for (device key, on-chain)");
const pending = await ok<Approval[]>("GET", "/api/approvals?status=pending", { token: extension });
const asked = (kind: Approval["payload"]["kind"], to?: string) => {
  const found = pending.find((approval) => approval.payload.kind === kind && (!to || (approval.payload.kind === "payment" && approval.payload.to.address === to)));
  if (!found) throw new Error(`FAILED: no pending ${kind} approval`);
  return found;
};
const swapAsked = (selling: string) => {
  const found = pending.find((approval) => approval.payload.kind === "swap" && approval.payload.sell.token.symbol === selling);
  if (found?.payload.kind !== "swap") throw new Error(`FAILED: no pending swap that sells ${selling}`);
  return { id: found.id, ...found.payload };
};
check(pending.length === 7 && pending.every((approval) => approval.requestedVia === "chat"), "seven requests from the chat wait: two payments, a sale, a buy, three rules");
const ruleAsked = (kind: Rule["params"]["kind"]) => {
  const found = pending.find((approval) => approval.payload.kind === "create_rule" && approval.payload.params.kind === kind);
  if (!found) throw new Error(`FAILED: no pending ${kind} rule`);
  return found;
};
const payment = asked("payment", mom);
const preview = await ok<Approval>("GET", `/api/approvals/${payment.id}`, { token: extension });
check(preview.simulation?.ok && preview.simulation.changes[0]?.delta === `-${tusd(100)}`, "simulation shows −100 tUSD");
const paid = await approve(extension, payment.id, device);
check(paid.status === "executed" && paid.signature, `100 tUSD paid with the owner's signature: ${paid.explorerUrl}`);
const [told] = await sql`select run_id from agent_events where conversation_id = ${conversation.id} and type = 'approval_updated' and payload->'approval'->>'id' = ${payment.id} and payload->'approval'->>'status' = 'executed'`;
check(told?.run_id === run.id, "the chat that asked is told: approval_updated, executed");
check((await ok<Approval>("POST", `/api/approvals/${asked("payment", stranger).id}/reject`, { token: extension })).status === "rejected", "payment to the stranger rejected");
const buy = swapAsked("tUSD");
const [usd, tsol] = [buy.sell.token.mint, buy.buy.token.mint];
check((await onChain(vault, tsol)) === 0n, "on-chain: the tSOL the AI key bought is gone again, sold by the AI key alone");
const sale = swapAsked("tJUP");
const beforeSale = await Promise.all([onChain(vault, tjup), onChain(vault, usd), onChain(treasury, tjup)]);
const soldBack = await approve(extension, sale.id, device);
check(soldBack.status === "executed" && soldBack.signature, `the sale the AI key may not make, signed by the owner: ${soldBack.explorerUrl}`);
const saleFee = BigInt(sale.fee?.amount ?? 0);
check(
  saleFee === feeOn(sale.sell.amount) &&
    (await onChain(vault, tjup)) === beforeSale[0] - BigInt(sale.sell.amount) &&
    (await onChain(vault, usd)) === beforeSale[1] + BigInt(sale.buy.amount) &&
    (await onChain(treasury, tjup)) >= beforeSale[2] + saleFee,
  "on-chain: the tJUP left the vault, the quoted tUSD arrived, Lune's fee (in tJUP) is in the treasury",
);
const swapped = await approve(extension, buy.id, device);
check(swapped.status === "executed" && swapped.signature, `buy over the limit, signed by the owner: ${swapped.explorerUrl}`);
const holdings = (await ok<WalletOverview>("GET", "/api/wallet", { token: extension })).portfolio.holdings;
check(
  holdings.some((holding) => holding.token.symbol === "tSOL" && holding.amount === buy.buy.amount && (holding.valueUsd ?? 0) > 40) && (await onChain(vault, tsol)) === BigInt(buy.buy.amount),
  "the wallet holds the tSOL that was quoted — on-chain — valued at the mainnet price of SOL",
);
const spentInto = await ok<Allowance | null>("GET", "/api/allowance", { token: extension });
check(spentInto?.remaining === tusd(30), "what the owner signs does not come out of the AI's allowance: 30 of 50 left");
// The window is a day's worth of slots on a fixed grid, and the chain does not keep to SLOT_MS exactly: the reset time has to follow its real pace.
const [slotNow, pace] = await Promise.all([ctx.connection.getSlot(), slotMs(ctx)]);
const windowSlots = Number(toSlots(86_400));
const windowEnds = Date.now() + (windowSlots - (slotNow % windowSlots)) * pace;
check(
  spentInto.resetsAt !== null && Math.abs(Date.parse(spentInto.resetsAt) - windowEnds) < 120_000,
  `the allowance resets when its on-chain window ends: ${spentInto.resetsAt} (${((windowEnds - Date.now()) / 3_600_000).toFixed(1)} h from now, at ${pace.toFixed(0)} ms a slot)`,
);
check((await approve(extension, ruleAsked("dca").id, device)).status === "executed", "rule confirmed by the owner");
const [rule] = await ok<Rule[]>("GET", "/api/rules", { token: extension });
check(rule?.status === "active" && rule.params.kind === "dca" && rule.runCount === 0, `rule "${rule?.name}" is active`);
check((await approve(extension, ruleAsked("brief").id, device)).status === "executed", "the daily brief confirmed by the owner");
const [morning] = await ok<Rule[]>("GET", "/api/rules", { token: extension });
const [{ timezone }] = await sql`select timezone from users where id = ${me.user.id}`;
const due = morning?.nextRunAt ? new Date(morning.nextRunAt) : null;
check(
  morning?.params.kind === "brief" && due && due.getTime() > Date.now() && due.getTime() <= Date.now() + 86_400_000 && new Intl.DateTimeFormat("en-GB", { timeStyle: "short", timeZone: timezone }).format(due) === "08:00",
  `rule "${morning?.name}" is active, first due the next time it is 8:00 for the user (${timezone}): ${morning?.nextRunAt}`,
);
await ok<Rule>("POST", `/api/rules/${morning.id}/pause`, { token: extension }); // off the schedule until the last step: its run takes the model

step("6. The rule runs on the schedule (cron, AI key, on-chain)");
const cron = () => ok<{ due: number; runs: { ruleId: string; status: RuleRun["status"]; summary: string }[] }>("GET", "/api/cron/automations", { token: process.env.CRON_SECRET });
await refuses(401, "cron without the secret", "GET", "/api/cron/automations");
await refuses(401, "cron with a session token", "GET", "/api/cron/automations", { token: extension });
const pass = await cron();
const ran = pass.runs.find((entry) => entry.ruleId === rule.id);
check(ran?.status === "ok", `the runner ran the rule: ${ran?.summary}`);
check(
  (await onChain(vault, tsol)) > BigInt(buy.buy.amount) && (await ok<Allowance | null>("GET", "/api/allowance", { token: extension }))?.remaining === tusd(28),
  "on-chain: the rule's tSOL is in the vault, bought by the AI key inside its allowance (28 of 50 left)",
);
const [recorded] = await ok<RuleRun[]>("GET", "/api/rules/runs", { token: extension });
check(recorded?.ruleId === rule.id && recorded.status === "ok" && recorded.explorerUrl, `the run is on record: ${recorded?.explorerUrl}`);
// A rule that sells: its price is long reached, so the next pass carries it out. Nobody is asked: tSOL is the AI key's to sell.
check((await approve(extension, ruleAsked("price_trigger").id, device)).status === "executed", "the rule that sells confirmed by the owner");
const takeProfit = (await ok<Rule[]>("GET", "/api/rules", { token: extension })).find((entry) => entry.params.kind === "price_trigger");
check(takeProfit?.status === "active", `rule "${takeProfit?.name}" is active`);
const beforeTrigger = await Promise.all([onChain(vault, tsol), onChain(vault, usd)]);
const secondPass = await cron();
check(!secondPass.runs.some((entry) => entry.ruleId === rule.id), "a second pass does not run it again");
const sellRun = secondPass.runs.find((entry) => entry.ruleId === takeProfit.id);
check(sellRun?.status === "ok" && sellRun.summary.startsWith("Sold "), `…and it runs the rule that sells: ${sellRun?.summary}`);
const [sellRecorded] = await ok<RuleRun[]>("GET", "/api/rules/runs", { token: extension });
check(
  sellRecorded?.ruleId === takeProfit.id &&
    sellRecorded.explorerUrl &&
    (await onChain(vault, tsol)) < beforeTrigger[0] &&
    (await onChain(vault, usd)) > beforeTrigger[1] &&
    (await ok<Allowance | null>("GET", "/api/allowance", { token: extension }))?.remaining === tusd(28) &&
    (await ok<Rule[]>("GET", "/api/rules", { token: extension })).find((entry) => entry.id === takeProfit.id)?.status === "ended",
  `on-chain: tSOL left the vault for tUSD, signed by the AI key with nobody asked; the allowance is where it was and the rule has ended: ${sellRecorded?.explorerUrl}`,
);
// It acts once. Switched back on behind the owner's back, it finds its own transaction on record and ends again without selling.
const afterSale = await onChain(vault, tsol);
await sql`update automation_rules set status = 'active', next_run_at = now() where id = ${takeProfit.id}`;
const thirdPass = await cron();
check(
  !thirdPass.runs.some((entry) => entry.ruleId === takeProfit.id) &&
    (await onChain(vault, tsol)) === afterSale &&
    (await ok<Rule[]>("GET", "/api/rules", { token: extension })).find((entry) => entry.id === takeProfit.id)?.status === "ended",
  "switched back on, the rule that has sold does not sell a second time",
);
// A price rule that cannot act yet (a buy over what is left of the allowance) is not over: it says so and stays on for another try.
const [beyond] = await sql`
  insert into automation_rules (user_id, wallet_id, name, params, status, next_run_at)
  select user_id, wallet_id, 'Buy more than the AI may', jsonb_set(jsonb_set(params, '{side}', '"buy"'), '{spend,amount}', to_jsonb(${tusd(40)}::text)), 'active', now()
  from automation_rules where id = ${takeProfit.id} returning id`;
const overBudget = (await cron()).runs.find((entry) => entry.ruleId === beyond?.id);
const stillOn = (await ok<Rule[]>("GET", "/api/rules", { token: extension })).find((entry) => entry.id === beyond?.id);
check(
  overBudget?.status === "skipped" && overBudget.summary.includes("try again") && stillOn?.status === "active" && stillOn.nextRunAt !== null && Date.parse(stillOn.nextRunAt) > Date.now() + 60_000,
  `a price rule that could not act stays on and says that it tries again: ${overBudget?.summary}`,
);
await sql`update automation_rules set status = 'ended', next_run_at = null where id = ${beyond?.id}`;
const scheduled = (await ok<Rule[]>("GET", "/api/rules", { token: extension })).find((entry) => entry.id === rule.id);
check(scheduled?.runCount === 1 && scheduled.nextRunAt && Date.parse(scheduled.nextRunAt) > Date.now(), "the rule is due again in an hour");
check((await ok<Rule>("POST", `/api/rules/${rule.id}/pause`, { token: extension })).status === "paused", "rule paused");
await refuses(409, "pausing a paused rule", "POST", `/api/rules/${rule.id}/pause`, { token: extension });
check((await ok<Rule>("POST", `/api/rules/${rule.id}/resume`, { token: extension })).status === "active", "rule resumed");
await ok<Rule>("POST", `/api/rules/${rule.id}/pause`, { token: extension }); // leaves nothing on the schedule behind

step("7. Send, Swap, Receive: the owner's own buttons (device key, on-chain)");
const tradable = await ok<SwapToken[]>("GET", "/api/swap/tokens", { token: extension });
const tbtc = tradable.find((entry) => entry.token.symbol === "tBTC")?.token.mint;
check(
  tbtc && tradable[0]?.token.mint === usd && tradable[0].priceUsd === 1 && tradable.map((entry) => entry.token.symbol).sort().join() === "tBONK,tBTC,tETH,tJUP,tSOL,tUSD" && tradable.every((entry) => (entry.priceUsd ?? 0) > 0 && entry.token.iconUrl),
  "swap tokens: tUSD first, then the five test tokens, each with an icon and a mainnet price",
);
check(BigInt(tradable.find((entry) => entry.token.mint === tsol)?.amount ?? 0) === (await onChain(vault, tsol)), "…and with what the wallet holds of it (Receive shows the same list and the vault address)");
await refuses(400, "a quote for a token the wallet does not know", "POST", "/api/swap/quote", { token: extension, body: { inputMint: usd, outputMint: stranger, amount: tusd(20) } });
await refuses(400, "a quote of a token for itself", "POST", "/api/swap/quote", { token: extension, body: { inputMint: tsol, outputMint: tsol, amount: "1000000" } });
await refuses(400, "a swap without a quote", "POST", "/api/swap", { token: extension, body: { quoteId: "nope" } });
const tooMuch = await ok<SwapQuote>("POST", "/api/swap/quote", { token: extension, body: { inputMint: usd, outputMint: tbtc, amount: tusd(5000) } });
check(!tooMuch.simulation.ok && tooMuch.simulation.warnings.some((warning) => warning.code === "would_fail"), "a quote for more than the wallet holds says that it would fail");
await refuses(400, "a swap of more than the wallet holds", "POST", "/api/swap", { token: extension, body: { quoteId: tooMuch.quoteId } });
const ownSwap = await requestSwap(extension, usd, tbtc, tusd(20));
const ownFee = feeOn(tusd(20));
check(
  ownSwap.quote.feeBps === Number(process.env.LUNE_FEE_BPS ?? 10) &&
    ownSwap.quote.fee.amount === ownFee.toString() &&
    ownSwap.quote.fee.token.mint === usd &&
    ownSwap.quote.minReceived.amount === ownSwap.quote.buy.amount &&
    ownSwap.quote.simulation.ok &&
    ownSwap.quote.simulation.fees?.network === "sponsored" &&
    Date.parse(ownSwap.quote.expiresAt) > Date.now(),
  `quote: 20 tUSD → ${ownSwap.quote.buy.amount} sats of tBTC, Lune fee ${ownFee} of the 20000000, ${ownSwap.quote.route}`,
);
check(
  ownSwap.approval.payload.kind === "swap" &&
    ownSwap.approval.status === "pending" &&
    ownSwap.approval.requestedVia === "extension" &&
    ownSwap.approval.payload.buy.amount === ownSwap.quote.buy.amount &&
    ownSwap.approval.payload.fee?.amount === ownSwap.quote.fee.amount &&
    ownSwap.approval.simulation?.ok &&
    ownSwap.approval.simulation.fees?.lune?.amount === ownSwap.quote.fee.amount,
  "POST /api/swap files the owner's approval at the quoted amounts, simulated, the fee shown",
);
// The quote with half a percent more to receive — inside what the market may move — under its old signature.
const [quoted = "", signed = ""] = ownSwap.quote.quoteId.split(".");
const better = { ...JSON.parse(Buffer.from(quoted, "base64url").toString()), bought: String((BigInt(ownSwap.quote.buy.amount) * 1005n) / 1000n) };
await refuses(400, "a swap from a quote that was touched up by half a percent", "POST", "/api/swap", { token: extension, body: { quoteId: `${Buffer.from(JSON.stringify(better)).toString("base64url")}.${signed}` } });
const beforeOwnSwap = await Promise.all([onChain(vault, usd), onChain(treasury, usd)]);
const ownSwapped = await approve(extension, ownSwap.approval.id, device);
check(ownSwapped.status === "executed" && ownSwapped.signature, `the owner's swap, one transaction: ${ownSwapped.explorerUrl}`);
check(
  (await onChain(vault, tbtc)) === BigInt(ownSwap.quote.buy.amount) && (await onChain(vault, usd)) === beforeOwnSwap[0] - BigInt(tusd(20)) && (await onChain(treasury, usd)) >= beforeOwnSwap[1] + ownFee,
  "on-chain: exactly the quoted tBTC arrived, 20 tUSD left, Lune's fee of it is in the treasury",
);
check((await ok<Allowance | null>("GET", "/api/allowance", { token: extension }))?.remaining === tusd(28), "the owner's own swap leaves the AI's allowance alone");

const momHad = await onChain(mom, usd);
const send = await ok<Approval>("POST", "/api/send", { token: extension, body: { to: { contactId: saved.contact.id }, mint: usd, amount: tusd(5), memo: "lunch" } });
check(
  send.payload.kind === "payment" && send.payload.to.address === mom && send.payload.to.name === "Mom" && send.requestedVia === "extension" && send.simulation?.ok && warned(send).length === 0 && send.simulation.fees?.network === "sponsored" && send.simulation.fees.lune === null,
  "POST /api/send to a contact: a payment approval, simulated, no warnings, network fee sponsored, no Lune fee",
);
const sentToMom = await approve(extension, send.id, device);
check(sentToMom.status === "executed" && (await onChain(mom, usd)) === momHad + BigInt(tusd(5)), `5 tUSD sent to Mom, on-chain: ${sentToMom.explorerUrl}`);
const risky = await ok<Approval>("POST", "/api/send", { token: extension, body: { to: { address: lookalikeOf(mom) }, mint: usd, amount: tusd(1) } });
check(warned(risky).includes("lookalike_address") && risky.payload.kind === "payment" && risky.payload.to.name === null, "sending to a lookalike of Mom's address: the approval warns");
check((await ok<Approval>("POST", `/api/approvals/${risky.id}/reject`, { token: extension })).status === "rejected", "…and the owner turns it down");
const friend = Keypair.generate().publicKey.toBase58();
const gift = await ok<Approval>("POST", "/api/send", { token: extension, body: { to: { address: friend }, mint: tbtc, amount: ownSwap.quote.buy.amount } });
check(gift.simulation?.ok && (["first_time_recipient", "drains_balance"] as const).every((code) => warned(gift).includes(code)), "sending all the tBTC to a new address: warned that it was never paid and that this is everything");
const gifted = await approve(extension, gift.id, device);
check(gifted.status === "executed" && (await onChain(friend, tbtc)) === BigInt(ownSwap.quote.buy.amount) && (await onChain(vault, tbtc)) === 0n, `the tBTC is the friend's, on-chain: ${gifted.explorerUrl}`);
await refuses(400, "sending more than the wallet holds", "POST", "/api/send", { token: extension, body: { to: { address: friend }, mint: tbtc, amount: "1" } });
await refuses(400, "sending to the wallet's own address", "POST", "/api/send", { token: extension, body: { to: { address: vault }, mint: usd, amount: tusd(1) } });
await refuses(400, "sending a token the wallet does not know", "POST", "/api/send", { token: extension, body: { to: { address: friend }, mint: stranger, amount: "1" } });
await refuses(400, "sending to a contact that is not there", "POST", "/api/send", { token: extension, body: { to: { contactId: crypto.randomUUID() }, mint: usd, amount: tusd(1) } });
await refuses(400, "sending nothing", "POST", "/api/send", { token: extension, body: { to: { address: friend }, mint: usd, amount: "0" } });
await refuses(400, "sending more than a token amount can be", "POST", "/api/send", { token: extension, body: { to: { address: friend }, mint: usd, amount: (2n ** 64n).toString() } });
await refuses(400, "sending to base58 text that is not a 32-byte address", "POST", "/api/send", { token: extension, body: { to: { address: "1".repeat(44) }, mint: usd, amount: tusd(1) } });
await refuses(400, "a memo with a character no screen can show", "POST", "/api/send", { token: extension, body: { to: { address: friend }, mint: usd, amount: tusd(1), memo: "rent\u0000" } });
await refuses(400, "an allowance of nothing", "PUT", "/api/allowance", { token: extension, body: { periodLimit: "0" } });
// Any token for any other: a tenth of the tSOL for tETH, the dollar token on neither side.
const teth = tradable.find((entry) => entry.token.symbol === "tETH")?.token.mint;
check(teth, "tETH is on the swap list");
const worth = ({ token, amount }: SwapQuote["sell"]) => Number(formatUnits(amount, token.decimals)) * (tradable.find((entry) => entry.token.mint === token.mint)?.priceUsd ?? 0);
const beforeCross = await Promise.all([onChain(vault, tsol), onChain(vault, teth), onChain(treasury, tsol)]);
const cross = await requestSwap(extension, tsol, teth, String(beforeCross[0] / 10n));
const crossFee = feeOn(cross.quote.sell.amount);
check(
  cross.quote.fee.token.mint === tsol && cross.quote.fee.amount === crossFee.toString() && cross.quote.simulation.ok && cross.approval.simulation?.ok && Math.abs(worth(cross.quote.buy) / worth(cross.quote.sell) - 1) < 0.03,
  `quote for a pair without the dollar token: ${formatUnits(cross.quote.sell.amount, 9)} tSOL → ${formatUnits(cross.quote.buy.amount, cross.quote.buy.token.decimals)} tETH, worth the same within 3% at the two market prices, the fee in tSOL, ${cross.quote.route}`,
);
const crossed = await approve(extension, cross.approval.id, device);
check(crossed.status === "executed" && crossed.signature, `tSOL swapped for tETH, one transaction: ${crossed.explorerUrl}`);
check(
  (await onChain(vault, tsol)) === beforeCross[0] - BigInt(cross.quote.sell.amount) && (await onChain(vault, teth)) === beforeCross[1] + BigInt(cross.quote.buy.amount) && (await onChain(treasury, tsol)) >= beforeCross[2] + crossFee,
  "on-chain: the tSOL left the vault, exactly the quoted tETH arrived, Lune's fee (in tSOL) is in the treasury",
);

step("8. Pairing: the phone's passkey becomes a second owner");
const pairing = await ok<PairingCreated>("POST", "/api/pairing", { token: extension });
const code = new URL(pairing.url).pathname.split("/").pop() ?? "";
await refuses(410, "unknown pairing code", "GET", "/api/pairing/claim?code=nope");
const claim = await ok<PairingClaimOptions>("GET", `/api/pairing/claim?code=${code}`);
check(claim.displayName === "Smoke Test" && claim.browser === "Arc extension", "phone sees whose wallet and which browser");
const phone = newPasskey();
const claimed = await ok<PairingClaimed>("POST", "/api/pairing/claim", { body: { code, label: "iPhone", registration: phone.register(claim.options.challenge) } });
await refuses(410, "code used twice", "GET", `/api/pairing/claim?code=${code}`);
check((await ok<PairingClaimStatus>("GET", `/api/pairing/claim/status?claimToken=${claimed.claimToken}`)).session === null, "no phone session before the extension signs");
const seen = await ok<Pairing>("GET", `/api/pairing/${pairing.id}`, { token: extension });
check(seen.status === "claimed" && seen.device?.label === "iPhone" && seen.approvalId, "extension sees the phone and an add_signer approval");
const added = await approve(extension, seen.approvalId, device);
check(added.status === "executed" && added.signature, `passkey added on-chain: ${added.explorerUrl}`);
const done = await ok<PairingClaimStatus>("GET", `/api/pairing/claim/status?claimToken=${claimed.claimToken}`);
check(done.status === "completed" && done.session?.session.kind === "web", "phone receives its session");
check((await ok<PairingClaimStatus>("GET", `/api/pairing/claim/status?claimToken=${claimed.claimToken}`)).session === null, "…only once");
const web = done.session.token;
check((await ok<Me>("GET", "/api/me", { token: web })).signers.filter((signer) => signer.state === "active").length === 3, "three active signers: device, AI, passkey");

step("9. Phone: passkey confirmation (server-verified) and passkey transactions (chain-verified)");
const dad = Keypair.generate().publicKey.toBase58();
const savedDad = await ok<SaveContactResponse>("POST", "/api/contacts", { token: web, body: { name: "Dad", address: dad, source: "manual" } });
const dadRequest = await ok<OwnerSignRequest>("POST", `/api/approvals/${savedDad.approval.id}/prepare`, { token: web, body: { signer: phone.ref } });
check(dadRequest.type === "passkey" && dadRequest.options.challenge === sha256(ownerConfirmationMessage(savedDad.approval.id)).toString("base64url"), "passkey challenge = SHA-256 of the confirmation text");
await refuses(401, "assertion over another challenge", "POST", `/api/approvals/${savedDad.approval.id}/submit`, {
  token: web,
  body: { signature: { type: "passkey", id: savedDad.approval.id, assertion: phone.assert(sha256("something else").toString("base64url")) } },
});
check((await approve(web, savedDad.approval.id, phone)).status === "executed", "contact confirmed with a passkey assertion");
const lower = await ok<Approval>("PUT", "/api/allowance", { token: web, body: { periodLimit: tusd(20) } });
const lowered = await approve(web, lower.id, phone);
check(lowered.status === "executed" && lowered.signature, `allowance changed to 20/day with the passkey: ${lowered.explorerUrl}`);
check((await ok<Allowance | null>("GET", "/api/allowance", { token: web }))?.periodLimit === tusd(20), "chain reports 20/day");
const beforeHalf = await Promise.all([onChain(vault, tsol), onChain(vault, usd)]);
const half = await requestSwap(web, tsol, usd, String(beforeHalf[0] / 2n));
check(half.approval.requestedVia === "web" && half.approval.simulation?.ok && half.quote.fee.token.mint === tsol, "the phone asks to sell half the tSOL: an approval, the fee in tSOL");
const halved = await approve(web, half.approval.id, phone);
check(halved.status === "executed" && halved.signature, `sold with the passkey, one transaction: ${halved.explorerUrl}`);
check((await onChain(vault, tsol)) === beforeHalf[0] - beforeHalf[0] / 2n && (await onChain(vault, usd)) === beforeHalf[1] + BigInt(half.quote.buy.amount), "on-chain: half the tSOL left, the quoted tUSD arrived");
const removal = await ok<Approval>("DELETE", `/api/contacts/addresses/${savedDad.contact.addresses[0]?.id}`, { token: web });
check((await ok<Approval>("POST", `/api/approvals/${removal.id}/reject`, { token: web })).status === "rejected", "removal rejected");
contacts = await ok<Contact[]>("GET", "/api/contacts", { token: web });
check(contacts.find((contact) => contact.name === "Dad")?.addresses[0]?.allowlist === "active", "rejected removal leaves the contact active");
const removalAgain = await ok<Approval>("DELETE", `/api/contacts/addresses/${savedDad.contact.addresses[0]?.id}`, { token: web });
await approve(web, removalAgain.id, phone);
check(!(await ok<Contact[]>("GET", "/api/contacts", { token: web })).some((contact) => contact.name === "Dad"), "confirmed removal drops the contact");

step("10. Stolen AI key: the whole balance, then the other tokens, straight to the chain");
const attack = Bun.spawn(["bun", "--env-file=../../.env", "src/server/scripts/compromised-agent.ts", me.wallet.vaultAddress], { cwd: webApp, stdout: "pipe", stderr: "inherit" });
const attackOutput = await new Response(attack.stdout).text();
check((await attack.exited) === 0 && attackOutput.split("Blocked by the chain").length === 4, "attack script ran: the transfers of the tUSD, the tSOL and the tETH to the attacker were all refused");
console.log(attackOutput.split("\n").filter((line) => /Refused transaction|Blocked/.test(line)).map((line) => `       ${line}`).join("\n"));
const activity = await ok<ActivityPage>("GET", "/api/activity", { token: extension });
const blocked = activity.items.find((item) => item.type === "blocked" && item.reason === "limit_exceeded" && !item.injectionSuspected);
check(blocked?.type === "blocked" && blocked.blockedBy === "chain" && blocked.amount?.token.mint === usd && blocked.signature, "activity shows the attempt on the balance as blocked by the chain's daily limit, with amount and transaction");
const untouchable = activity.items.find((item) => item.type === "blocked" && item.amount?.token.mint === tsol);
check(untouchable?.type === "blocked" && untouchable.blockedBy === "chain" && untouchable.reason === "other" && untouchable.signature, `…and the attempt on the tSOL, which the AI key can hand to the bank and to nobody else: ${untouchable?.explorerUrl}`);
check(activity.items.some((item) => item.type === "blocked" && item.counterparty?.address === stranger && item.injectionSuspected), "activity shows the AI's payment to the stranger as blocked by the chain");
check(activity.items.some((item) => item.type === "payment" && item.direction === "outgoing" && item.signer === "ai_agent" && item.counterparty.name === "Mom"), "activity shows the AI's payment to Mom");
check(activity.items.some((item) => item.type === "payment" && item.direction === "outgoing" && item.signer === "owner" && item.counterparty.name === "Mom"), "activity shows the owner's payment to Mom");
check(activity.items.some((item) => item.type === "payment" && item.direction === "incoming" && item.signer === "server"), "activity shows the demo grant");
const swaps = activity.items.flatMap((item) => (item.type === "swap" ? [item] : []));
check(
  swaps.length === 8 && swaps.every((item) => item.status === "confirmed") && swaps.filter((item) => item.signer === "ai_agent").length === 3 && swaps.filter((item) => item.sold.token.mint !== usd && item.bought.token.mint !== usd).length === 2,
  "activity shows the eight swaps, each with both of its sides: three by the AI key, five signed by the owner, two of them without the dollar token",
);
check(activity.items.some((item) => item.type === "payment" && item.signer === "owner" && item.amount.token.mint === tbtc && item.counterparty.address === friend), "activity shows the tBTC that was sent, though it never touched the main token");
const ruleRun = activity.items.find((item) => item.type === "rule_run" && item.rule.id === rule.id);
check(ruleRun?.type === "rule_run" && ruleRun.signer === "ai_agent" && ruleRun.changes.length === 2, `activity shows the rule's run: ${ruleRun?.type === "rule_run" ? ruleRun.summary : ""}`);
check((await ok<ActivityPage["items"][number]>("GET", `/api/activity/${blocked.id}`, { token: extension })).id === blocked.id, "activity item readable by id");

step("11. Sign-in with each key, sessions");
const deviceLogin = await deviceProof(device);
const again = await ok<SessionToken>("POST", "/api/auth/device", { body: deviceLogin, timezone: "Mars/Olympus_Mons" });
check((await clock()) === "Europe/Berlin", "a zone that does not exist is ignored: the clock stays as it was");
check(again.session.kind === "extension", "device key signs in");
await refuses(410, "login challenge reused", "POST", "/api/auth/device", { body: deviceLogin });
const login = await ok<{ options: PublicKeyCredentialRequestOptionsJSON }>("POST", "/api/auth/passkey/options");
check((await ok<SessionToken>("POST", "/api/auth/passkey", { timezone: "Asia/Tokyo", body: { assertion: phone.assert(login.options.challenge) } })).session.kind === "web", "passkey signs in");
check((await clock()) === "Asia/Tokyo", "signing in from a device in another zone moves the user's clock (Asia/Tokyo)");
check((await ok<Session[]>("GET", "/api/sessions", { token: extension })).length === 4, "four live sessions");
await ok<null>("DELETE", `/api/sessions/${again.session.id}`, { token: extension });
await refuses(401, "revoked session", "GET", "/api/me", { token: again.token });

step("12. Phone-first onboarding (a synced passkey as the first owner, in a browser that adds its own clientDataJSON key)");
const created = await ok<PasskeyOptionsResponse>("POST", "/api/onboarding/passkey-options", { body: { displayName: "Phone First" } });
check(created.token.symbol === "tUSD" && created.token.decimals === 6, "the main token is public before there is an account");
const firstKey = newPasskey(CHROME_EXTRA, true);
const firstOwner = { owner: { type: "passkey", registration: firstKey.register(created.options.challenge) }, label: "iPhone", periodLimit: parseUnits("30", created.token.decimals).toString() };
// A name the database cannot store is turned away before the passkey is looked at: the registration is still good.
await refuses(400, "a name that is not plain text", "POST", "/api/onboarding", { body: { ...firstOwner, displayName: "Phone\u0000First" } });
const second = await ok<OnboardingResponse>("POST", "/api/onboarding", { body: { ...firstOwner, displayName: "Phone First" } });
check(second.session.session.kind === "web" && second.approval.payload.kind === "update_allowance" && second.approval.payload.periodLimit === tusd(30), "the same passkey works on the retry: wallet created, chosen allowance of 30/day pending");
check(second.approval.payload.token.mint === created.token.mint, "the allowance is in the token that was announced");
await refuses(410, "the passkey registration used a second time", "POST", "/api/onboarding", { body: { ...firstOwner, displayName: "Phone First" } });
const switchedOn = await approve(second.session.token, second.approval.id, firstKey);
check(switchedOn.status === "executed" && switchedOn.signature, `allowance set with the passkey, extra clientDataJSON key and all: ${switchedOn.explorerUrl}`);
const phoneVault = second.me.wallet.vaultAddress;
const alone = await requestSwap(second.session.token, usd, tsol, tusd(15));
check(alone.approval.simulation?.ok && alone.approval.simulation.changes.length === 2 && alone.approval.simulation.fees?.lune?.amount === feeOn(tusd(15)).toString(), "a wallet with only a passkey: the swap approval shows the amounts and the fee without a simulation");
const aloneSwapped = await approve(second.session.token, alone.approval.id, firstKey);
check(aloneSwapped.status === "executed" && (await onChain(phoneVault, tsol)) === BigInt(alone.quote.buy.amount), `swap signed with the passkey alone, extra clientDataJSON key and all: ${aloneSwapped.explorerUrl}`);
const passItOn = await ok<Approval>("POST", "/api/send", { token: second.session.token, body: { to: { address: friend }, mint: tsol, amount: alone.quote.buy.amount } });
const passedOn = await approve(second.session.token, passItOn.id, firstKey);
check(passedOn.status === "executed" && (await onChain(friend, tsol)) === BigInt(alone.quote.buy.amount) && (await onChain(phoneVault, tsol)) === 0n, `the tSOL sent on to an address that never held any, with the same passkey: ${passedOn.explorerUrl}`);
const fromPhone = await ok<PairingCreated>("POST", "/api/pairing", { token: second.session.token });
check((await ok<PairingClaimOptions>("GET", `/api/pairing/claim?code=${new URL(fromPhone.url).pathname.split("/").pop()}`)).browser === "iPhone", "a pairing started on the phone names the phone");
await refuses(404, "another user's approval", "GET", `/api/approvals/${payment.id}`, { token: second.session.token });
await refuses(404, "another user's pairing", "GET", `/api/pairing/${pairing.id}`, { token: second.session.token });

step("13. I already have Lune: a new extension joins the phone's wallet, let in from another browser that has the synced passkey");
await sql`delete from rate_limits where key like 'join:create:%'`; // every run asks from the same address
const joinStatus = (joinToken: string) => ok<JoinStatus>("GET", `/api/join/status?joinToken=${joinToken}`);
const laptop = newDevice();
await refuses(401, "a join request signed by another key", "POST", "/api/join", { body: { owner: { type: "device", ...(await deviceProof(wrong)), publicKey: laptop.publicKey }, label: "Chrome on MacBook" } });
const laptopProof = { type: "device", ...(await deviceProof(laptop)) };
const laptopAsk = await ok<JoinCreated>("POST", "/api/join", { body: { owner: laptopProof, label: "Chrome on MacBook" } });
check(/^[0-9A-HJKMNP-TV-Z]{8}$/.test(laptopAsk.code) && laptopAsk.url === `${origin.origin}/link/${laptopAsk.code}` && laptopAsk.publicKey === laptop.publicKey, `the new extension gets a code to show (${formatJoinCode(laptopAsk.code)}) and a link for a QR`);
await refuses(410, "the same proof used for a second request", "POST", "/api/join", { body: { owner: laptopProof, label: "Chrome on MacBook" } });
await refuses(400, "a device name that is more than a line of plain text", "POST", "/api/join", { body: { owner: { type: "device", ...(await deviceProof(laptop)) }, label: "Chrome\nApprove now\u202E" } });
await refuses(409, "a join request from a key that already has a wallet", "POST", "/api/join", { body: { owner: { type: "device", ...(await deviceProof(device)) }, label: "Arc extension" } });
const waiting = await joinStatus(laptopAsk.joinToken);
check(waiting.status === "pending" && waiting.session === null && waiting.wallet === undefined, "it waits: pending, no session, no wallet yet");
// It also asked a second time, before anybody answered: that code comes up again once the key is on a wallet.
const laptopAgain = await ok<JoinCreated>("POST", "/api/join", { body: { owner: { type: "device", ...(await deviceProof(laptop)) }, label: "Chrome on MacBook" } });
await refuses(401, "its key cannot sign in before an owner lets it in", "POST", "/api/auth/device", { body: await deviceProof(laptop) });
await refuses(401, "a join code without a session", "GET", `/api/join/${laptopAsk.code}`);
// The owner's other browser has the same passkey, synced, and signs in with it. (Safari adds nothing to clientDataJSON.)
const mac = firstKey.inBrowser({});
const macLogin = await ok<{ options: PublicKeyCredentialRequestOptionsJSON }>("POST", "/api/auth/passkey/options");
const macSession = (await ok<SessionToken>("POST", "/api/auth/passkey", { body: { assertion: mac.assert(macLogin.options.challenge) } })).token;
check((await ok<Me>("GET", "/api/me", { token: macSession })).user.displayName === "Phone First", "the synced passkey signs in on the owner's other browser");
await refuses(400, "a code that cannot be one", "GET", "/api/join/nope", { token: macSession });
await refuses(410, "an unknown join code", "GET", "/api/join/ZZZZZZZZ", { token: macSession });
const request = await ok<Join>("GET", `/api/join/${formatJoinCode(laptopAsk.code).toLowerCase()}`, { token: macSession });
check(
  request.status === "pending" && request.approvalId === null && request.device.label === "Chrome on MacBook" && request.device.kind === "owner_device" && request.device.publicKey === laptop.publicKey && Date.parse(request.createdAt) <= Date.now(),
  "typed in lower case with a dash, the code shows who is asking, with which key, since when",
);
const accepted = await ok<JoinAccepted>("POST", `/api/join/${laptopAsk.code}/accept`, { token: macSession });
check(accepted.status === "claimed" && accepted.approvalId && accepted.approval.id === accepted.approvalId && accepted.sign === undefined, "accepting opens an approval and returns it");
const readyToSign = await ok<JoinAccepted>("POST", `/api/join/${laptopAsk.code}/accept`, { token: macSession, body: { signer: mac.ref } });
check(readyToSign.approvalId === accepted.approvalId && readyToSign.sign?.type === "passkey" && readyToSign.sign.id === accepted.approvalId, "accepting twice opens no second one; with the signing key named, the approval comes ready to sign");
await refuses(410, "the code used by another wallet's owner", "POST", `/api/join/${laptopAsk.code}/accept`, { token: extension });
const letIn = await ok<Approval>("GET", `/api/approvals/${accepted.approvalId}`, { token: macSession });
check(
  letIn.payload.kind === "add_signer" && letIn.payload.signerKind === "owner_device" && letIn.payload.requestedByNewDevice === true && letIn.reason?.includes("only if you started this") && letIn.reason.endsWith('"Chrome on MacBook".'),
  "the approval is marked as asked by the new device, and warns the owner before it quotes the device's name",
);
const takenIn = await joinStatus(laptopAsk.joinToken);
check(takenIn.status === "claimed" && takenIn.wallet?.displayName === "Phone First" && takenIn.wallet.vaultAddress === phoneVault, "the new extension sees that it was accepted, and into whose wallet");
await sql`update users set display_name = ${UNNAMED_OWNER} where id = ${second.me.user.id}`;
const unnamed = (await joinStatus(laptopAsk.joinToken)).wallet;
await sql`update users set display_name = 'Phone First' where id = ${second.me.user.id}`;
check(unnamed?.displayName === null && unnamed.vaultAddress === phoneVault, "a wallet whose owner gave no name shows no name to another device, only its address");
const joined = await ok<Approval>("POST", `/api/approvals/${accepted.approvalId}/submit`, {
  token: macSession,
  body: { signature: { type: "passkey", id: accepted.approvalId, assertion: mac.assert(readyToSign.sign.options.challenge) } },
});
check(joined.status === "executed" && joined.signature, `device key added on-chain, signed in the other browser with the synced passkey, straight from what accepting returned: ${joined.explorerUrl}`);
const arrived = await joinStatus(laptopAsk.joinToken);
check(arrived.status === "completed" && arrived.session?.session.kind === "extension", "the new extension receives its session");
check((await joinStatus(laptopAsk.joinToken)).session === null, "…only once");
check((await ok<SessionToken>("POST", "/api/auth/device", { body: await deviceProof(laptop) })).session.kind === "extension", "from now on its key signs in");
await refuses(409, "its other code, taken by a second wallet: one key, one wallet", "POST", `/api/join/${laptopAgain.code}/accept`, { token: extension });
const raise = await ok<Approval>("PUT", "/api/allowance", { token: arrived.session.token, body: { periodLimit: tusd(40) } });
const raised = await approve(arrived.session.token, raise.id, laptop);
check(raised.status === "executed" && raised.signature, `and signs as an owner: allowance changed with the new device key: ${raised.explorerUrl}`);

step("14. I already have Lune: a new phone joins the extension's wallet with its own passkey, let in with the device key");
const joinOptions = await ok<JoinPasskeyOptions>("POST", "/api/join/passkey-options", { body: {} });
check(joinOptions.options.user.name === "Lune wallet", "a device that does not know the wallet's name yet gets passkey options without giving one");
const pixel = newPasskey(CHROME_EXTRA);
const pixelOwner = { type: "passkey", registration: pixel.register(joinOptions.options.challenge) };
const askedPhone = await ok<JoinCreated>("POST", "/api/join", { body: { owner: pixelOwner, label: "Pixel" } });
await refuses(410, "the passkey registration used for a second request", "POST", "/api/join", { body: { owner: pixelOwner, label: "Pixel" } });
const phoneRequest = await ok<JoinAccepted>("POST", `/api/join/${askedPhone.code}/accept`, { token: extension, body: { signer: device.ref } });
check(
  phoneRequest.status === "claimed" && phoneRequest.device.kind === "owner_passkey" && phoneRequest.device.label === "Pixel" && phoneRequest.device.publicKey === askedPhone.publicKey && phoneRequest.approvalId && phoneRequest.sign?.type === "device",
  "the extension accepts the phone's request: the same key on both screens, and the transaction to sign in the same answer",
);
const phoneAdded = await ok<Approval>("POST", `/api/approvals/${phoneRequest.approvalId}/submit`, {
  token: extension,
  body: { signature: { type: "device", id: phoneRequest.approvalId, signature: device.sign(Buffer.from(phoneRequest.sign.message, "base64")) } },
});
check(phoneAdded.status === "executed" && phoneAdded.signature, `passkey added on-chain, signed with the device key in one step: ${phoneAdded.explorerUrl}`);
const phoneArrived = await joinStatus(askedPhone.joinToken);
check(phoneArrived.status === "completed" && phoneArrived.session?.session.kind === "web", "the new phone receives its session");
const cap = await ok<Approval>("PUT", "/api/allowance", { token: phoneArrived.session.token, body: { periodLimit: tusd(25) } });
const capped = await approve(phoneArrived.session.token, cap.id, pixel);
check(capped.status === "executed" && capped.signature, `and its passkey signs as an owner: ${capped.explorerUrl}`);
const pixelLogin = await ok<{ options: PublicKeyCredentialRequestOptionsJSON }>("POST", "/api/auth/passkey/options");
check((await ok<SessionToken>("POST", "/api/auth/passkey", { body: { assertion: pixel.assert(pixelLogin.options.challenge) } })).session.kind === "web", "and signs in");
check((await ok<Me>("GET", "/api/me", { token: extension })).signers.filter((signer) => signer.state === "active").length === 4, "four active signers: device, AI, two passkeys");

step("15. Join requests that go nowhere: rejected, expired, too many");
const intruder = newDevice();
const ask = async (label: string, key: Device) => ok<JoinCreated>("POST", "/api/join", { body: { owner: { type: "device", ...(await deviceProof(key)) }, label } });
const unwanted = await ask("Someone's laptop", intruder);
await refuses(410, "a join code is not a pairing code", "GET", `/api/pairing/claim?code=${unwanted.code}`);
const turnedDown = await ok<Join>("POST", `/api/join/${unwanted.code}/reject`, { token: extension });
check(turnedDown.status === "rejected" && !turnedDown.cancelled, "rejected at first sight: by an owner, not cancelled");
const heard = await joinStatus(unwanted.joinToken);
check(heard.status === "rejected" && !heard.cancelled, "the device that asked is told");
await refuses(409, "accepting what was rejected", "POST", `/api/join/${unwanted.code}/accept`, { token: extension });
// It asks again; the owner accepts by mistake, then rejects: the approval is what gets rejected.
const insisting = await ask("Someone's laptop", intruder);
const mistake = await ok<Join>("POST", `/api/join/${insisting.code}/accept`, { token: extension });
check((await ok<Join>("POST", `/api/join/${insisting.code}/reject`, { token: extension })).status === "rejected", "rejected after accepting");
check((await ok<Approval>("GET", `/api/approvals/${mistake.approvalId}`, { token: extension })).status === "rejected" && (await joinStatus(insisting.joinToken)).session === null, "its approval is rejected, and no session comes of it");
// A third time, turned down on the approval screen itself.
const third = await ok<Join>("POST", `/api/join/${(await ask("Someone's laptop", intruder)).code}/accept`, { token: extension });
check((await ok<Approval>("POST", `/api/approvals/${third.approvalId}/reject`, { token: extension })).status === "rejected", "the same key can ask again, and its approval can be rejected like any other");
// A fourth time the owner accepts and then leaves it: the approval runs out, and the key can still ask again.
const forgotten = await ask("Someone's laptop", intruder);
const stale = await ok<Join>("POST", `/api/join/${forgotten.code}/accept`, { token: extension });
await sql`update approvals set expires_at = now() - interval '1 second' where id = ${stale.approvalId}`;
check((await joinStatus(forgotten.joinToken)).status === "expired", "an accepted request whose approval ran out reads expired");
const fifth = await ask("Someone's laptop", intruder);
const reopened = await ok<Join>("POST", `/api/join/${fifth.code}/accept`, { token: extension });
check(reopened.status === "claimed" && reopened.approvalId && reopened.approvalId !== stale.approvalId, "and the same key is accepted again afterwards, with a new approval");
// While that approval is open the key is spoken for: no second wallet can take it.
const sixth = await ask("Someone's laptop", intruder);
await refuses(409, "a key that one wallet is adding, accepted by another wallet", "POST", `/api/join/${sixth.code}/accept`, { token: macSession });
check((await joinStatus(sixth.joinToken)).status === "pending", "which leaves that code as it was");
check((await ok<Join>("POST", `/api/join/${fifth.code}/reject`, { token: extension })).status === "rejected", "the open one is rejected in the end");
await refuses(401, "the rejected key cannot sign in", "POST", "/api/auth/device", { body: await deviceProof(intruder) });
// The new device can take its request back: before anybody answered…
const cancel = (joinToken: string) => ok<JoinStatus>("POST", "/api/join/cancel", { body: { joinToken } });
const withdrawn = await ask("Changed my mind", newDevice());
const gone = await cancel(withdrawn.joinToken);
check(gone.status === "rejected" && gone.cancelled === true && (await joinStatus(withdrawn.joinToken)).cancelled === true, "the new device cancels its request");
const seenGone = await ok<Join>("GET", `/api/join/${withdrawn.code}`, { token: extension });
check(seenGone.status === "rejected" && seenGone.cancelled === true, "an owner who looks the code up sees that the device withdrew it");
await refuses(409, "accepting a cancelled request", "POST", `/api/join/${withdrawn.code}/accept`, { token: extension });
// …and after an owner accepted, when the wallet that took it is not the one it meant.
const notMine = await ask("Not my wallet", newDevice());
const opened = await ok<JoinAccepted>("POST", `/api/join/${notMine.code}/accept`, { token: extension });
const isPending = async () => (await ok<Approval[]>("GET", "/api/approvals?status=pending", { token: extension })).some((approval) => approval.id === opened.approvalId);
check(await isPending(), "an accepted request is on the owner's list");
const left = await cancel(notMine.joinToken);
check(left.status === "rejected" && left.cancelled === true, "the new device cancels after it was accepted");
const closed = await ok<Approval>("GET", `/api/approvals/${opened.approvalId}`, { token: extension });
check(!(await isPending()) && closed.status === "rejected" && closed.error === "The device withdrew its request.", "its approval left the owner's list, rejected, and says who ended it");
check((await ok<Join>("GET", `/api/join/${notMine.code}`, { token: extension })).cancelled === true && (await joinStatus(notMine.joinToken)).cancelled === true, "the owner's view of the request and the device's own both say cancelled");
check((await ok<Approval>("GET", `/api/approvals/${mistake.approvalId}`, { token: extension })).error === null, "an approval an owner rejected carries no such note");
await refuses(409, "signing what the new device cancelled", "POST", `/api/approvals/${opened.approvalId}/prepare`, { token: extension, body: { signer: device.ref } });
check((await cancel(notMine.joinToken)).status === "rejected", "cancelling twice changes nothing");
await refuses(409, "cancelling after an owner added the device", "POST", "/api/join/cancel", { body: { joinToken: laptopAsk.joinToken } });
await refuses(404, "cancelling with an unknown token", "POST", "/api/join/cancel", { body: { joinToken: "x".repeat(43) } });
await refuses(404, "a pairing's claim token used as a join token", "POST", "/api/join/cancel", { body: { joinToken: claimed.claimToken } });
const late = await ask("Late", newDevice());
await sql`update pairing_codes set expires_at = now() - interval '1 second' where encode(claim_token_hash, 'hex') = ${sha256(late.joinToken).toString("hex")}`;
await refuses(410, "an expired join code", "GET", `/api/join/${late.code}`, { token: extension });
await refuses(410, "accepting an expired join code", "POST", `/api/join/${late.code}/accept`, { token: extension });
check((await joinStatus(late.joinToken)).status === "expired", "the device that asked sees that it expired");
let wrongCodes = 0;
while (wrongCodes < 40 && (await call("GET", "/api/join/ZZZZZZZZ", { token: macSession })).status === 410) wrongCodes++;
await refuses(429, `after ${wrongCodes} more wrong codes the app has to wait`, "GET", "/api/join/ZZZZZZZZ", { token: macSession });

step("16. The daily brief: its hour comes, the runner hands it to the agent, the agent writes it into the chat (the model)");
/** The chat's event log, as far as this step reads it (@lune/agent's AgentEvent). */
type ChatEvent = { type: string; seq: number; text?: string; rule?: string; interim?: boolean; status?: string; widget?: { type: string } };
const chat = async () => (await ok<{ events: ChatEvent[] }>("GET", "/api/agent/conversation", { token: extension })).events;
check((await chat()).length === 0, "the user's conversation is empty: nobody has written in it");
await sql`update automation_rules set next_run_at = now() - interval '1 hour' where id = ${morning.id}`; // its hour went by while it was paused
const resumed = await ok<Rule>("POST", `/api/rules/${morning.id}/resume`, { token: extension });
check(
  resumed.nextRunAt && Date.parse(resumed.nextRunAt) > Date.now() && !(await cron()).runs.some((entry) => entry.ruleId === morning.id),
  `resumed after its hour went by, the brief does not come late: it waits for the next 8:00 (${resumed.nextRunAt})`,
);
await sql`update automation_rules set next_run_at = now() where id = ${morning.id}`; // 8:00, by hand
const briefed = (await cron()).runs.find((entry) => entry.ruleId === morning.id);
check(briefed?.status === "ok", `the runner ran the rule: ${briefed?.summary}`);
check(!(await cron()).runs.some((entry) => entry.ruleId === morning.id), "a second pass does not ask for the brief again");
check((await ok<Rule>("POST", `/api/rules/${morning.id}/pause`, { token: extension })).runCount === 1, "rule paused: nothing is left on the schedule");
let events = await chat();
for (let waited = 0; waited < 180 && !events.some((event) => event.type === "run_finished"); waited += 2) {
  await Bun.sleep(2000);
  events = await chat();
}
const asking = events.filter((event) => event.type === "user_message");
check(asking.length === 1 && asking[0]?.rule === morning.name, `one message in the conversation, the rule's own (shown as "${morning.name}"), not the user's`);
check(events.find((event) => event.type === "run_finished")?.status === "completed", "the agent's run completed");
const answer = events.filter((event) => event.type === "assistant_message" && !event.interim).at(-1);
check(answer?.text, `the brief is in the chat as the assistant's turn, with ${events.flatMap((event) => (event.type === "widget" && event.widget ? [event.widget.type] : [])).join(", ") || "no"} widget(s):\n\n${answer?.text}\n`);

console.log(`\nAll ${checks} checks passed. The run cost the fee payer ${((solAtStart - (await feePayerSol())) / 1e9).toFixed(5)} SOL.`);
await sql.close();
