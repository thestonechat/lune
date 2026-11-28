/**
 * Devnet de-risk spike — and the end-to-end check of src/solana — for the Swig smart account (PLAN §6).
 *
 *   bun run spike
 *
 * Fee payer = bank (.keys/bank.json), token = tUSD. It plays all three parties with throwaway keys:
 * the extension's device key (ed25519 owner), a software passkey (secp256r1 owner), and the server's AI key.
 * Keys, addresses and finished steps are kept in .keys/spike.json (gitignored) so reruns reuse the same accounts.
 */
import { createECDH, createHash, createPrivateKey, sign } from "node:crypto";
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import {
  AuthorityType,
  createApproveInstruction,
  createBurnInstruction,
  createSetAuthorityInstruction,
  createTransferCheckedInstruction,
  createTransferInstruction,
} from "@solana/spl-token";
import { Connection, Keypair, PublicKey, type TransactionInstruction } from "@solana/web3.js";
import {
  Actions,
  createEd25519AuthorityInfo,
  getAddAuthorityInstructions,
  getSignInstructions,
  getUpdateAuthorityInstructions,
  updateAuthorityReplaceAllActions,
} from "@swig-wallet/classic";
import type { PasskeyAssertion } from "../src/contracts/signing";
import {
  aiRoleActions,
  buildOwnerAction,
  buildTransaction,
  createSmartAccount,
  describeFailure,
  explorerUrl,
  findRole,
  getAllowance,
  getBalance,
  getHistory,
  getSigners,
  keypairFromJson,
  loadAccount,
  sendTokens,
  simulateTransfer,
  submitOwnerAction,
  toAddress,
  tokenAccountOf,
  toSlots,
  transferToken,
  type ChainContext,
  type OwnerAction,
  type OwnerKey,
  type OwnerProof,
  type SmartAccount,
  type TxOutcome,
} from "../src/solana";
import { asSolanaAddress, asSolanaSignature, type SolanaAddress, type SolanaSignature } from "../src/types";

const KEYS_DIR = new URL("../../../.keys/", import.meta.url).pathname;
const STATE_FILE = `${KEYS_DIR}spike.json`;
const TUSD = (amount: number) => BigInt(amount) * 1_000_000n; // 6 decimals
const DAY = 86_400;

if (!process.env.SOLANA_RPC_URL || !process.env.TUSD_MINT) throw new Error("SOLANA_RPC_URL / TUSD_MINT missing");
const bank = keypairFromJson(readFileSync(`${KEYS_DIR}bank.json`, "utf8"));
const ctx: ChainContext = { connection: new Connection(process.env.SOLANA_RPC_URL, "confirmed"), feePayer: bank, network: "devnet" };
const mint = asSolanaAddress(process.env.TUSD_MINT);

// ── Persistent state ─────────────────────────────────────────────────────────

type State = {
  device: number[]; // ed25519 owner key, as the extension vault holds it
  ai: number[]; // ed25519 AI key, as the server holds it
  passkey: string; // P-256 private key (hex), as a phone passkey holds it
  recipient: SolanaAddress; // any wallet — the chain does not care who the AI pays, only how much
  spare?: SolanaAddress; // a key that is an owner for a moment (its secret is never kept)
  newcomer?: SolanaAddress; // a wallet that has never held the token: paying it opens its token account
  wallet?: SmartAccount & { signature: SolanaSignature };
  done: Record<string, string>; // step → transaction signature
};

function loadState(): State {
  if (existsSync(STATE_FILE)) return JSON.parse(readFileSync(STATE_FILE, "utf8")) as State;
  const passkey = createECDH("prime256v1");
  passkey.generateKeys();
  return {
    device: Array.from(Keypair.generate().secretKey),
    ai: Array.from(Keypair.generate().secretKey),
    passkey: passkey.getPrivateKey("hex"),
    recipient: toAddress(Keypair.generate().publicKey),
    done: {},
  };
}

const state = loadState();
const saveState = () => writeFileSync(STATE_FILE, JSON.stringify(state, null, 2), { mode: 0o600 });

// ── The three key holders ────────────────────────────────────────────────────

const ai = Keypair.fromSecretKey(Uint8Array.from(state.ai));
const aiKey = toAddress(ai.publicKey);

/** The extension: signs raw bytes with its ed25519 key (`vault.signMessage`). */
const deviceKeypair = Keypair.fromSecretKey(Uint8Array.from(state.device));
const device: OwnerKey = { type: "device", publicKey: toAddress(deviceKeypair.publicKey) };
const devicePrivateKey = createPrivateKey({
  key: Buffer.concat([Buffer.from("302e020100300506032b657004220420", "hex"), deviceKeypair.secretKey.subarray(0, 32)]), // PKCS#8 wrapper + seed
  format: "der",
  type: "pkcs8",
});
const deviceSign = (message: string): OwnerProof => ({
  type: "device",
  signature: sign(null, Buffer.from(message, "base64"), devicePrivateKey).toString("base64"),
});

/** The phone: a software authenticator that answers a WebAuthn challenge the way `navigator.credentials.get()` does. */
const passkeyCurve = createECDH("prime256v1");
passkeyCurve.setPrivateKey(state.passkey, "hex");
const passkey: OwnerKey = { type: "passkey", publicKey: passkeyCurve.getPublicKey("hex", "compressed") };
const passkeyPoint = passkeyCurve.getPublicKey().subarray(1); // x ‖ y
const passkeyPrivateKey = createPrivateKey({
  key: {
    kty: "EC",
    crv: "P-256",
    d: Buffer.from(state.passkey, "hex").toString("base64url"),
    x: passkeyPoint.subarray(0, 32).toString("base64url"),
    y: passkeyPoint.subarray(32).toString("base64url"),
  },
  format: "jwk",
});
const origin = new URL(process.env.NEXT_PUBLIC_APP_URL ?? "http://localhost:3000");
const sha256 = (data: Uint8Array | string) => createHash("sha256").update(data).digest();
/** What Chrome adds to clientDataJSON at random, so that nobody compares it against a template. */
const CHROME_EXTRA = { other_keys_can_be_added_here: "do not compare clientDataJSON against a template. See https://goo.gl/yabPex" };
function passkeySign(challenge: string, extra: Record<string, unknown> = {}): OwnerProof {
  const clientDataJSON = Buffer.from(JSON.stringify({ type: "webauthn.get", challenge, origin: origin.origin, crossOrigin: false, ...extra }));
  // rpIdHash ‖ flags (user present + verified) ‖ signature counter
  const authenticatorData = Buffer.concat([sha256(origin.hostname), Buffer.from([0x05]), Buffer.alloc(4)]);
  const signature = sign("sha256", Buffer.concat([authenticatorData, sha256(clientDataJSON)]), passkeyPrivateKey); // DER, like a browser
  const assertion: PasskeyAssertion["response"] = {
    clientDataJSON: clientDataJSON.toString("base64url"),
    authenticatorData: authenticatorData.toString("base64url"),
    signature: signature.toString("base64url"),
  };
  return { type: "passkey", assertion };
}

// ── Steps ────────────────────────────────────────────────────────────────────

/** Runs a step once; later runs print the recorded transaction instead. */
async function step(name: string, expect: "confirmed" | "failed", run: () => Promise<TxOutcome>): Promise<void> {
  const recorded = state.done[name];
  if (recorded) return console.log(`↩︎  ${name}\n     ${explorerUrl("tx", asSolanaSignature(recorded), "devnet")}`);
  const outcome = await run();
  if (outcome.status !== expect) throw new Error(`${name}: expected ${expect}, got ${JSON.stringify(outcome)}`);
  console.log(`${outcome.status === "confirmed" ? "✅" : "⛔"} ${name}`);
  if (outcome.status === "failed") console.log(`     refused on-chain: ${outcome.failure.reason}  ${outcome.failure.message}`);
  console.log(`     ${explorerUrl("tx", outcome.signature, "devnet")}`);
  state.done[name] = outcome.signature;
  saveState();
}

/** build → the owner's device signs → submit, exactly as the API will do it across two requests. */
async function asOwner(owner: OwnerKey, action: OwnerAction, clientDataExtra?: Record<string, unknown>): Promise<TxOutcome> {
  const request = { account: wallet.account, owner, action };
  const challenge = await buildOwnerAction(ctx, request);
  const proof = challenge.type === "device" ? deviceSign(challenge.message) : passkeySign(challenge.challenge, clientDataExtra);
  return submitOwnerAction(ctx, request, challenge, proof);
}

/** The AI key tries a transfer: first simulated (what the agent shows / decides on), then sent. */
async function asAi(amount: bigint, skipPreflight = false): Promise<TxOutcome> {
  const to = state.recipient;
  const simulation = await simulateTransfer(ctx, wallet.account, aiKey, { mint, to, amount });
  const summary = simulation.ok ? simulation.changes.map(({ delta }) => `vault ${delta} base units`).join(", ") : `would be refused: ${simulation.failure.reason}`;
  console.log(`   simulate → ${summary}`);
  return transferToken(ctx, { account: wallet.account, aiKey: ai, mint, to, amount, skipPreflight });
}

const solBefore = await ctx.connection.getBalance(bank.publicKey);
console.log(`Bank ${toAddress(bank.publicKey)}  ${solBefore / 1e9} SOL`);

// 1. Smart account with the device key as owner. Only the fee payer signs.
state.wallet ??= await createSmartAccount(ctx, device);
saveState();
const wallet = state.wallet;
console.log(`Smart account ${wallet.account}  created in ${explorerUrl("tx", wallet.signature, "devnet")}\nVault (deposit address) ${wallet.vault}`);
await step("fund the vault with 200 tUSD", "confirmed", () => sendTokens(ctx, bank, wallet.vault, mint, TUSD(200)));

// 2. The owner grants the AI its allowance — the one limit the chain enforces.
await step("owner (device) grants the AI 50 tUSD/day", "confirmed", () =>
  asOwner(device, { kind: "set_allowance", aiKey, mint, perPeriod: TUSD(50), periodSeconds: DAY, sells: [] }),
);

// 3. Inside the cap the AI key can pay any address. Over it the chain refuses — sent with skipPreflight so the refusal lands.
await step("AI sends 10 tUSD (inside the daily cap)", "confirmed", () => asAi(TUSD(10)));
await step("AI sends 100 tUSD (over the daily cap)", "failed", () => asAi(TUSD(100), true));

// What could a stolen AI key do to get past the cap? Simulated only — nothing is sent.
const { swig, vault } = await loadAccount(ctx, wallet.account);
const aiRoleId = findRole(swig, aiKey).id;
const payer = { payer: bank.publicKey };
const mintKey = new PublicKey(mint);
const vaultTokens = tokenAccountOf(mintKey, vault);
const recipientTokens = tokenAccountOf(mintKey, new PublicKey(state.recipient));
const throughAccount = (...inner: TransactionInstruction[]) => getSignInstructions(swig, aiRoleId, inner, false, payer);
const send = (amount: number) => createTransferInstruction(vaultTokens, recipientTokens, vault, TUSD(amount));
const biggerAllowance = aiRoleActions([{ mint: mintKey, recurringAmount: TUSD(1_000_000), window: toSlots(DAY) }], [], bank.publicKey);
const attempts: [string, TransactionInstruction[]][] = [
  ["send the rest of the cap twice in one transaction", await throughAccount(send(30), send(30))],
  ["send 100 tUSD with the other transfer instruction", await throughAccount(createTransferCheckedInstruction(vaultTokens, mintKey, recipientTokens, vault, TUSD(100), 6))],
  ["burn more of the vault's tokens than the cap", await throughAccount(createBurnInstruction(vaultTokens, mintKey, vault, TUSD(60)))],
  ["make itself a delegate of the vault's tokens", await throughAccount(createApproveInstruction(vaultTokens, ai.publicKey, vault, TUSD(200)))],
  ["take ownership of the vault's token account", await throughAccount(createSetAuthorityInstruction(vaultTokens, vault, AuthorityType.AccountOwner, ai.publicKey))],
  ["raise its own allowance", await getUpdateAuthorityInstructions(swig, aiRoleId, aiRoleId, updateAuthorityReplaceAllActions(biggerAllowance), payer)],
  [
    "add a new full-access key to the account",
    await getAddAuthorityInstructions(swig, aiRoleId, createEd25519AuthorityInfo(Keypair.generate().publicKey), Actions.set().all().get(), payer),
  ],
];
for (const [name, instructions] of attempts) {
  const { value } = await ctx.connection.simulateTransaction(await buildTransaction(ctx, instructions), { sigVerify: false });
  console.log(`${value.err ? "⛔" : "‼️  NOT BLOCKED:"} AI key tries to ${name} → ${value.err ? describeFailure(value.err).message : "succeeds"}`);
}

// 4. "Add to phone": the device owner adds a passkey as a second owner. The passkey then approves the payment the
//    AI could not make, and changes the AI's allowance — each is one Swig instruction, so one Face ID prompt.
await step("owner (device) adds a passkey (secp256r1) as second owner", "confirmed", () => asOwner(device, { kind: "add_owner", owner: passkey }));
await step("owner (passkey, WebAuthn assertion) approves the 100 tUSD payment", "confirmed", () =>
  asOwner(passkey, { kind: "transfer", mint, to: state.recipient, amount: TUSD(100) }),
);
await step("owner (passkey) changes the AI's daily cap to 20 tUSD", "confirmed", () =>
  asOwner(passkey, { kind: "set_allowance", aiKey, mint, perPeriod: TUSD(20), periodSeconds: DAY, sells: [] }),
);
for (const amount of [30, 10]) {
  const simulation = await simulateTransfer(ctx, wallet.account, aiKey, { mint, to: state.recipient, amount: TUSD(amount) });
  console.log(`   AI ${amount} tUSD under the new cap: ${simulation.ok ? "would go through" : `would be refused (${simulation.failure.reason})`}`);
}

// 5. The passkey manages signers too.
state.spare ??= toAddress(Keypair.generate().publicKey);
saveState();
const spare: OwnerKey = { type: "device", publicKey: state.spare };
await step("owner (passkey) adds a spare owner key", "confirmed", () => asOwner(passkey, { kind: "add_owner", owner: spare }));
await step("owner (device) removes the spare owner key", "confirmed", async () =>
  asOwner(device, { kind: "remove_signer", roleId: findRole((await loadAccount(ctx, wallet.account)).swig, spare).id }),
);

// 6. Real browsers put more into clientDataJSON than the four fields above: Chrome adds a key at random, and the spec
//    lets any browser add its own. The account program must accept the assertion all the same — with the largest
//    transaction an owner sends (a payment that also opens the recipient's token account) still fitting.
await step("owner (passkey, Chrome's extra clientDataJSON key) changes the AI's daily cap", "confirmed", () =>
  asOwner(passkey, { kind: "set_allowance", aiKey, mint, perPeriod: TUSD(20), periodSeconds: DAY, sells: [] }, CHROME_EXTRA),
);
const newcomer = (state.newcomer ??= toAddress(Keypair.generate().publicKey));
saveState();
await step("owner (passkey, extra key and an unknown one) pays 1 tUSD to a first-time recipient", "confirmed", () =>
  asOwner(passkey, { kind: "transfer", mint, to: newcomer, amount: TUSD(1) }, { ...CHROME_EXTRA, topOrigin: "https://some-embedding-site.example" }),
);
await step("owner (passkey, extra key) adds a spare owner key again", "confirmed", () => asOwner(passkey, { kind: "add_owner", owner: spare }, CHROME_EXTRA));
await step("owner (device) removes the spare owner key again", "confirmed", async () =>
  asOwner(device, { kind: "remove_signer", roleId: findRole((await loadAccount(ctx, wallet.account)).swig, spare).id }),
);

// ── What the chain says now ──────────────────────────────────────────────────

const allowance = await getAllowance(ctx, wallet.account, aiKey, mint);
console.log(`\nSigners: ${(await getSigners(ctx, wallet.account)).map((s) => `#${s.roleId} ${s.key.type}${s.fullAccess ? " (owner)" : " (limited)"}`).join(" · ")}`);
console.log(`AI allowance: ${allowance?.remaining} of ${allowance?.perPeriod} left, resets ${allowance?.resetsAt?.toISOString() ?? "—"}`);
console.log(`Vault balance: ${await getBalance(ctx, wallet.vault, mint)} base units`);
for (const item of await getHistory(ctx, wallet.vault, mint, { limit: 5 })) {
  console.log(`  ${item.at?.toISOString()}  ${item.delta}  ${item.counterparty ?? ""}  ${item.failure ? `refused: ${item.failure.reason}` : ""}`);
}
console.log(`SOL spent this run: ${(solBefore - (await ctx.connection.getBalance(bank.publicKey))) / 1e9}`);
