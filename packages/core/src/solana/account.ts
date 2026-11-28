/**
 * The smart account (Swig). One per user, two addresses:
 *   account — the Swig config account: who may sign (roles) and within which limits. Never holds funds.
 *   vault   — the wallet address (a PDA). Funds live in ITS token accounts. Deposit here, never to a signer.
 *
 * Roles
 *   owner keys — full control: the extension's device key (ed25519) and phone passkeys (secp256r1). They sign on
 *                the client; see owner.ts.
 *   AI key     — a server-held ed25519 key whose role is limited to:
 *       Program(SPL Token)                              may only call the token program
 *       TokenRecurringLimit(mint, perPeriod, window)    total spend per period, per token
 *     The Swig program enforces the cap: the most the AI key can ever move is the allowance, whoever holds it.
 *     WHO it may pay (saved contacts only) is the server's rule, not the chain's.
 */
import { createAssociatedTokenAccountIdempotentInstruction, createTransferInstruction, getAssociatedTokenAddressSync, TOKEN_PROGRAM_ID } from "@solana/spl-token";
import { PublicKey, type Keypair, type TransactionInstruction } from "@solana/web3.js";
import {
  ACTION_HEADER_LENGTH,
  Actions,
  AuthorityType,
  createEd25519AuthorityInfo,
  createSecp256r1AuthorityInfo,
  decodeActionPayload,
  fetchSwig,
  findSwigPda,
  findSwigSystemAddressPdaRaw,
  getActionHeaderDecoder,
  getCreateSwigInstruction,
  getSignInstructions,
  getSwigWalletAddress,
  Permission,
  type CreateAuthorityInfo,
  type Role,
  type Swig,
} from "@swig-wallet/classic";
import { asSolanaAddress, type SolanaAddress, type SolanaSignature } from "../types";
import { toAddress, type ChainContext } from "./context";
import { simulate, type SimulationResult } from "./simulate";
import { buildTransaction, sendTransaction, type TxOutcome } from "./tx";

/** Swig counts limit windows in slots. */
export const SLOT_MS = 400;

/** An owner key, written the way `wallet_signers.public_key` stores it. */
export type OwnerKey =
  /** ed25519 key in the extension vault — base58. */
  | { type: "device"; publicKey: SolanaAddress }
  /** secp256r1 passkey — 33-byte compressed public key, hex. */
  | { type: "passkey"; publicKey: string };

export type SmartAccount = { account: SolanaAddress; vault: SolanaAddress };
export type LoadedAccount = { swig: Swig; vault: PublicKey };
export type Transfer = { mint: SolanaAddress; to: SolanaAddress; amount: bigint };
/**
 * A trade against the bank (the fee payer), both sides in one transaction: the vault pays `sold` of one token — `fee`
 * of it to the treasury, the rest to the bank — and the bank pays `bought` of the other token into the vault.
 */
export type Swap = { sellMint: SolanaAddress; sold: bigint; buyMint: SolanaAddress; bought: bigint; fee: bigint; treasury: SolanaAddress };
/** `setup` runs outside the smart account, signed by the fee payer; `inner` is what the smart account has to authorize. */
export type VaultInstructions = { setup: TransactionInstruction[]; inner: TransactionInstruction[] };

export const toSlots = (seconds: number) => BigInt(Math.round((seconds * 1000) / SLOT_MS));
export const tokenAccountOf = (mint: PublicKey, holder: PublicKey) => getAssociatedTokenAddressSync(mint, holder, true);

export function authorityInfo(owner: OwnerKey): CreateAuthorityInfo {
  return owner.type === "device" ? createEd25519AuthorityInfo(new PublicKey(owner.publicKey)) : createSecp256r1AuthorityInfo(owner.publicKey);
}

/** Creates the account with `owner` as its first (permanent, full-access) role. Only the fee payer signs. */
export async function createSmartAccount(ctx: ChainContext, owner: OwnerKey): Promise<SmartAccount & { signature: SolanaSignature }> {
  const id = crypto.getRandomValues(new Uint8Array(32));
  const account = findSwigPda(id);
  const tx = await buildTransaction(ctx, [
    await getCreateSwigInstruction({ payer: ctx.feePayer.publicKey, id, actions: Actions.set().all().get(), authorityInfo: authorityInfo(owner) }),
  ]);
  tx.sign([ctx.feePayer]);
  const outcome = await sendTransaction(ctx, tx);
  if (outcome.status !== "confirmed") throw new Error(`Smart account creation failed: ${outcome.failure.message}`);
  const [vault] = await findSwigSystemAddressPdaRaw(account);
  return { account: toAddress(account), vault: asSolanaAddress(vault.toBase58()), signature: outcome.signature };
}

export async function loadAccount(ctx: ChainContext, account: SolanaAddress): Promise<LoadedAccount> {
  const swig = await fetchSwig(ctx.connection, new PublicKey(account));
  return { swig, vault: await getSwigWalletAddress(swig) };
}

/** The role held by a key: an owner key, or the AI key's address. */
export function findRole(swig: Swig, key: OwnerKey | SolanaAddress): Role {
  const role =
    typeof key === "string" || key.type === "device"
      ? swig.findRolesByEd25519SignerPk(new PublicKey(typeof key === "string" ? key : key.publicKey))[0]
      : swig.findRolesByAuthoritySigner(Buffer.from(key.publicKey, "hex"))[0];
  if (!role) throw new Error(`This key has no role on the account: ${typeof key === "string" ? key : key.publicKey}`);
  return role;
}

// ── Reading roles ────────────────────────────────────────────────────────────

export type AccountSigner = { roleId: number; key: OwnerKey; fullAccess: boolean };

/** Every key with a role on the account. `fullAccess` = an owner; the AI key shows up as a device-type key without it. */
export async function getSigners(ctx: ChainContext, account: SolanaAddress): Promise<AccountSigner[]> {
  const { swig } = await loadAccount(ctx, account);
  return swig.roles.flatMap((role): AccountSigner[] => {
    const fullAccess = role.actions.isRoot();
    if (role.authorityType === AuthorityType.Ed25519) {
      return [{ roleId: role.id, key: { type: "device", publicKey: asSolanaAddress(role.authority.addressString) }, fullAccess }];
    }
    if (role.authorityType === AuthorityType.Secp256r1) {
      return [{ roleId: role.id, key: { type: "passkey", publicKey: Buffer.from(role.authority.signer).toString("hex") }, fullAccess }];
    }
    return [];
  });
}

export type SpendLimit = { mint: PublicKey; recurringAmount: bigint; window: bigint };
type SpendLimitState = SpendLimit & { currentAmount: bigint; lastReset: bigint };

/** The AI role's spend limits, one per token, as stored on-chain. */
export function readLimits(role: Role): SpendLimitState[] {
  const raw = role.actions.bytes();
  const limits: SpendLimitState[] = [];
  let cursor = 0;
  for (let index = 0; index < role.actions.count; index++) {
    const header = getActionHeaderDecoder().decode(raw.slice(cursor, cursor + ACTION_HEADER_LENGTH));
    const action = decodeActionPayload(header.permission, raw.slice(cursor + ACTION_HEADER_LENGTH, header.boundary));
    cursor = header.boundary;
    if (action.permission === Permission.TokenRecurringLimit) limits.push({ ...action.data, mint: new PublicKey(action.data.mint) });
  }
  return limits;
}

/** The AI role's actions: token program only, and a total cap per token. */
export function aiRoleActions(limits: SpendLimit[]): Actions {
  const actions = Actions.set().programLimit({ programId: TOKEN_PROGRAM_ID });
  for (const { mint, recurringAmount, window } of limits) actions.tokenRecurringLimit({ mint, recurringAmount, window });
  return actions.get();
}

export type Allowance = {
  perPeriod: bigint;
  periodSeconds: number;
  remaining: bigint;
  /** When the current window ends; null when nothing has been spent in it. */
  resetsAt: Date | null;
};

/** What the AI key may still spend, read from the chain. null = the owner has not granted an allowance for this token. */
export async function getAllowance(ctx: ChainContext, account: SolanaAddress, aiKey: SolanaAddress, mint: SolanaAddress): Promise<Allowance | null> {
  const [{ swig }, slot] = await Promise.all([loadAccount(ctx, account), ctx.connection.getSlot()]);
  const role = swig.findRolesByEd25519SignerPk(new PublicKey(aiKey))[0];
  const limit = role && readLimits(role).find((entry) => entry.mint.equals(new PublicKey(mint)));
  if (!limit) return null;

  // The stored amount only resets on the next spend, so apply the program's reset rule here.
  const slotsLeft = limit.lastReset + limit.window - BigInt(slot);
  const windowOpen = slotsLeft >= 0n && limit.currentAmount < limit.recurringAmount;
  return {
    perPeriod: limit.recurringAmount,
    periodSeconds: (Number(limit.window) * SLOT_MS) / 1000,
    remaining: windowOpen ? limit.currentAmount : limit.recurringAmount,
    resetsAt: windowOpen ? new Date(Date.now() + (Number(slotsLeft) + 1) * SLOT_MS) : null,
  };
}

// ── Transfers ────────────────────────────────────────────────────────────────

/**
 * A token transfer out of the vault: `setup` creates the recipient's token account if missing (fee payer pays,
 * outside the smart account), `inner` is the transfer the smart account has to authorize.
 */
export function transferInstructions(ctx: ChainContext, vault: PublicKey, { mint, to, amount }: Transfer): VaultInstructions {
  const mintKey = new PublicKey(mint);
  const recipient = new PublicKey(to);
  const destination = tokenAccountOf(mintKey, recipient);
  return {
    setup: [createAssociatedTokenAccountIdempotentInstruction(ctx.feePayer.publicKey, destination, recipient, mintKey)],
    inner: [createTransferInstruction(tokenAccountOf(mintKey, vault), destination, vault, amount)],
  };
}

/**
 * A swap: the bank's payment is an ordinary transfer signed by the fee payer (`setup`); the vault's payment and the
 * fee are what the smart account authorizes (`inner`). Every token account involved must exist — the vault's for the
 * bought token is the one that may not yet (`ensureTokenAccount`).
 */
export function swapInstructions(ctx: ChainContext, vault: PublicKey, { sellMint, sold, buyMint, bought, fee, treasury }: Swap): VaultInstructions {
  const bank = ctx.feePayer.publicKey;
  const [sell, buy] = [new PublicKey(sellMint), new PublicKey(buyMint)];
  const paidFrom = tokenAccountOf(sell, vault);
  return {
    setup: [createTransferInstruction(tokenAccountOf(buy, bank), tokenAccountOf(buy, vault), bank, bought)],
    inner: [
      createTransferInstruction(paidFrom, tokenAccountOf(sell, bank), vault, sold - fee),
      ...(fee > 0n ? [createTransferInstruction(paidFrom, tokenAccountOf(sell, new PublicKey(treasury)), vault, fee)] : []),
    ],
  };
}

type Build = (vault: PublicKey) => VaultInstructions;

async function authorizedBy(ctx: ChainContext, account: SolanaAddress, signer: SolanaAddress, build: Build) {
  const { swig, vault } = await loadAccount(ctx, account);
  const { setup, inner } = build(vault);
  const authorized = await getSignInstructions(swig, findRole(swig, signer).id, inner, false, { payer: ctx.feePayer.publicKey });
  return { tx: await buildTransaction(ctx, [...setup, ...authorized]), vault: toAddress(vault) };
}

async function simulateAs(ctx: ChainContext, account: SolanaAddress, signer: SolanaAddress, build: Build): Promise<SimulationResult> {
  const { tx, vault } = await authorizedBy(ctx, account, signer, build);
  return simulate(ctx.connection, tx, vault);
}

/**
 * What a transfer would do if `signer` (the AI key, or an owner's device key) sent it now — nothing is signed or sent.
 * For the AI key, `ok: false` with `limit_exceeded` means the transfer is over its allowance and needs the owner's approval.
 */
export const simulateTransfer = (ctx: ChainContext, account: SolanaAddress, signer: SolanaAddress, transfer: Transfer) =>
  simulateAs(ctx, account, signer, (vault) => transferInstructions(ctx, vault, transfer));

/** What a swap would do if `signer` sent it now: both sides of it show in the wallet's balance changes. */
export const simulateSwap = (ctx: ChainContext, account: SolanaAddress, signer: SolanaAddress, swap: Swap) =>
  simulateAs(ctx, account, signer, (vault) => swapInstructions(ctx, vault, swap));

/** The AI key signing on its own. `skipPreflight` sends even what simulation says will be refused, so the refusal lands on-chain (`failed`, with a signature). */
type AsAi = { account: SolanaAddress; aiKey: Keypair; skipPreflight?: boolean };

async function sendAsAi(ctx: ChainContext, { account, aiKey, skipPreflight }: AsAi, build: Build): Promise<TxOutcome> {
  const { tx } = await authorizedBy(ctx, account, toAddress(aiKey.publicKey), build);
  tx.sign([ctx.feePayer, aiKey]);
  return sendTransaction(ctx, tx, { skipPreflight });
}

/**
 * Sends a transfer signed by the AI key alone. The program decides: inside the allowance it confirms, over it it is refused.
 * The chain accepts any recipient — check that it is a saved contact BEFORE calling this.
 */
export const transferToken = (ctx: ChainContext, { account, aiKey, skipPreflight, ...transfer }: Transfer & AsAi) =>
  sendAsAi(ctx, { account, aiKey, skipPreflight }, (vault) => transferInstructions(ctx, vault, transfer));

/** Sends a swap signed by the AI key alone: what it sells counts against its allowance like any other spending. */
export const swapTokens = (ctx: ChainContext, { account, aiKey, skipPreflight, ...swap }: Swap & AsAi) =>
  sendAsAi(ctx, { account, aiKey, skipPreflight }, (vault) => swapInstructions(ctx, vault, swap));
