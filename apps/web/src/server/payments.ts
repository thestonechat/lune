/**
 * Money the AI moves. Tools hand over exact values; this module decides what the AI key sends on its own, what
 * waits for the owner and what is refused. The model has no say in it.
 *
 *   more than the wallet holds            → refused here, nothing sent
 *   saved contact, within today's limit   → sent with the AI key
 *   saved contact, over the limit         → owner approval
 *   not a saved contact                   → owner approval — except, in demo mode, a stranger asking for more than
 *                                           the whole daily limit: that is sent anyway so the chain refuses it on
 *                                           the record (the attack demo). It cannot succeed: the limit is on-chain.
 *   a rule on the schedule (unattended)   → never asks the owner: outside the above it is refused.
 */
import type { ActionOutcome, PayRequest } from "@lune/agent";
import { formatUnits, type BalanceChange, type Counterparty, type Money, type Simulation, type Warning } from "@lune/core/contracts";
import { explorerUrl, getAllowance, getBalance, openKeypair, simulateTransfer, transferToken, type SimulationResult, type TxOutcome } from "@lune/core/solana";
import { asSolanaAddress, type SolanaAddress } from "@lune/core/types";
import { contactAddresses, contacts, db, transactions, walletSigners } from "@lune/db";
import { and, eq, isNull } from "drizzle-orm";
import { logBlocked, type BlockedAttempt } from "./activity";
import { findApprovalRequest, requestApprovalOnce } from "./approvals";
import { ApiFailure } from "./http";
import { aiSigner, chain, defaultToken, loadWallet, toToken, type TokenRow, type WalletRow } from "./wallet";

/** Who is acting: a chat run (its approval card follows the owner's decision) or a rule on the schedule. */
export type Origin = { agentRunId: string | null; unattended?: boolean };

export type TransactionRow = typeof transactions.$inferSelect;
type NewTransaction = Pick<
  typeof transactions.$inferInsert,
  "kind" | "direction" | "signer" | "tokenId" | "amount" | "counterpartyAddress" | "contactId" | "memo" | "boughtTokenId" | "boughtAmount" | "feeAmount"
>;
export type SendKey = { idempotencyKey: string; agentRunId: string | null };

/** The attack demo runs only where the money is test money. */
const demoMode = () => chain().network === "devnet";
export const warn = (code: Warning["code"], severity: Warning["severity"], message: string): Warning => ({ code, severity, message });

/** What an earlier call with this idempotency key did, if there was one. */
export async function findSent(userId: string, idempotencyKey: string): Promise<TransactionRow | undefined> {
  const [row] = await db.select().from(transactions).where(and(eq(transactions.userId, userId), eq(transactions.idempotencyKey, idempotencyKey)));
  if (row?.status === "building" || row?.status === "submitted") throw new ApiFailure("conflict", "This is already being processed");
  return row;
}

/**
 * Sends one transaction under an idempotency key and keeps a record of it whatever happens. The record is written
 * first, so a second call with the same key cannot send again.
 */
export async function sendOnce(wallet: WalletRow, key: SendKey, record: NewTransaction, send: () => Promise<TxOutcome>): Promise<TransactionRow> {
  const [claimed] = await db
    .insert(transactions)
    .values({ ...record, ...key, userId: wallet.userId, walletId: wallet.id, status: "building" })
    .onConflictDoNothing()
    .returning({ id: transactions.id });
  if (!claimed) throw new ApiFailure("conflict", "This is already being processed");
  const settle = async (values: Partial<typeof transactions.$inferInsert>) => {
    const [row] = await db.update(transactions).set(values).where(eq(transactions.id, claimed.id)).returning();
    if (!row) throw new Error("The transaction record disappeared");
    return row;
  };
  const outcome = await send().catch(async (error: unknown) => {
    // Unreachable network or an expired blockhash: it was not confirmed and can no longer land.
    await settle({ status: "dropped", errorMessage: error instanceof Error ? error.message : String(error) });
    throw error;
  });
  const landed = { signature: outcome.status === "rejected" ? null : outcome.signature, confirmedAt: outcome.status === "rejected" ? null : new Date().toISOString() };
  if (outcome.status === "confirmed") return settle({ ...landed, status: "confirmed" });
  return settle({ ...landed, status: "failed", errorCode: outcome.failure.reason, errorMessage: outcome.failure.message });
}

type AiKey = Awaited<ReturnType<typeof openKeypair>>;

/**
 * One transaction signed by the AI key alone (`send`), once per idempotency key. A refusal is logged as a blocked
 * attempt to move `record.amount` as `attempt` says.
 */
export async function sendWithAiKey(
  wallet: WalletRow,
  key: SendKey,
  record: NewTransaction,
  attempt: Pick<BlockedAttempt, "mint" | "to" | "injectionSuspected">,
  send: (aiKey: AiKey) => Promise<TxOutcome>,
): Promise<TransactionRow> {
  const { secretCiphertext } = await aiSigner(wallet.id);
  if (!secretCiphertext) throw new Error("The wallet's AI key has no stored secret");
  const aiKey = await openKeypair(secretCiphertext);
  const row = await sendOnce(wallet, key, record, () => send(aiKey));
  if (row.status === "failed") {
    await logBlocked(wallet.userId, {
      ...attempt,
      reason: row.errorCode === "limit_exceeded" ? "limit_exceeded" : "other",
      blockedBy: row.signature ? "chain" : "server",
      amount: record.amount?.toString() ?? null,
      signature: row.signature,
      errorMessage: row.errorMessage,
    });
  }
  return row;
}

/** A recorded transaction as the chat's receipt — or, when nothing ever left the server, as a refusal. `swap` = what a swap bought and Lune's fee on it. */
export function toOutcome(row: TransactionRow, amount: Money, counterparty: Counterparty | null, swap?: { bought: Money; fee: Money }): ActionOutcome {
  const overLimit = row.errorCode === "limit_exceeded";
  const error = overLimit ? "Over the AI key's on-chain spending limit." : (row.errorMessage ?? "The network did not confirm it.");
  if (!row.signature) return { kind: "blocked", blocked: { reason: overLimit ? "limit_exceeded" : "other", message: error, amount, counterparty } };
  const failed = row.status === "failed";
  return {
    kind: "executed",
    tx: {
      status: failed ? "failed" : "confirmed",
      signature: row.signature,
      explorerUrl: explorerUrl("tx", row.signature, chain().network),
      amount,
      counterparty,
      ...swap,
      blockedByChain: failed && overLimit,
      error: failed ? error : null,
    },
  };
}

/** Lune refuses outright: nothing is sent and there is nothing to approve. */
export const refused = (reason: "destination_not_allowed" | "limit_exceeded" | "other", message: string, amount: Money, counterparty: Counterparty | null): ActionOutcome => ({
  kind: "blocked",
  blocked: { reason, message, amount, counterparty },
});

/** What the AI key may still spend, straight from the chain. Null until the owner has granted an allowance. */
export async function spendingRoom(wallet: WalletRow, token: TokenRow) {
  const ai = await aiSigner(wallet.id);
  return getAllowance(chain(), wallet.accountAddress, asSolanaAddress(ai.publicKey), token.mint);
}

/**
 * What an owner-signed action will do, for the approval card: the `expected` balance changes and what it costs
 * (`lune` = Lune's own fee, if any). When the wallet has a device key the action is simulated as that key and the
 * simulator's numbers are shown; a passkey cannot stand in for a simulation, so then it is the plain arithmetic.
 */
export async function preview(
  wallet: WalletRow,
  simulateAs: (device: SolanaAddress) => Promise<SimulationResult>,
  expected: BalanceChange[],
  lune: Money | null,
  warnings: Warning[],
): Promise<Simulation> {
  const [device] = await db
    .select({ publicKey: walletSigners.publicKey })
    .from(walletSigners)
    .where(and(eq(walletSigners.walletId, wallet.id), eq(walletSigners.kind, "owner_device"), eq(walletSigners.state, "active")))
    .limit(1);
  const result = device ? await simulateAs(asSolanaAddress(device.publicKey)) : null;
  const fees = { network: "sponsored", lune } as const;
  if (result && !result.ok) {
    return { ok: false, changes: [], warnings: [...warnings, warn("would_fail", "danger", "The network would refuse this as it stands.")], error: result.failure.message, fees };
  }
  const changes = result ? expected.map(({ token }) => ({ token, delta: (result.changes.find((change) => change.mint === token.mint)?.delta ?? 0n).toString() })) : expected;
  return { ok: true, changes, warnings, error: null, fees };
}

/** The contact the owner saved this address under, if they did. Only these may be paid without the owner. */
export async function savedContact(userId: string, address: string): Promise<{ id: string; name: string } | undefined> {
  const [contact] = await db
    .select({ id: contacts.id, name: contacts.name })
    .from(contactAddresses)
    .innerJoin(contacts, eq(contactAddresses.contactId, contacts.id))
    .where(and(eq(contactAddresses.userId, userId), eq(contactAddresses.address, asSolanaAddress(address)), eq(contactAddresses.state, "active"), isNull(contacts.deletedAt)));
  return contact;
}

export async function payAsAgent(userId: string, request: PayRequest, origin: Origin): Promise<ActionOutcome> {
  const wallet = await loadWallet(userId);
  const token = await defaultToken();
  if (request.amount.token.mint !== token.mint) throw new ApiFailure("invalid_request", `Payments are made in ${token.symbol}.`);
  const amount: Money = { token: toToken(token), amount: request.amount.amount };
  const value = BigInt(amount.amount);
  if (value <= 0n) throw new ApiFailure("invalid_request", "The amount to pay must be more than zero.");
  const show = (units: bigint) => `${formatUnits(units, token.decimals)} ${token.symbol}`;

  const [earlier, filed, balance, room, contact] = await Promise.all([
    findSent(userId, request.idempotencyKey),
    findApprovalRequest(userId, request.idempotencyKey),
    getBalance(chain(), wallet.vaultAddress, token.mint),
    spendingRoom(wallet, token),
    savedContact(userId, request.to.address),
  ]);
  // A contact is what the owner confirmed, never what the request claims.
  const to: Counterparty = { address: request.to.address, name: contact?.name ?? null, contactId: contact?.id ?? null };
  // The same call again gets what it got the first time, whatever has changed since.
  if (earlier) return toOutcome(earlier, amount, to);
  if (filed) return { kind: "approval_required", approval: filed };
  const saved = contact !== undefined && contact.id === request.to.contactId;
  const withinLimit = room !== null && value <= room.remaining;

  if (value > balance) return refused("other", `The wallet holds ${show(balance)}, less than this payment.`, amount, to);

  const key = { idempotencyKey: request.idempotencyKey, agentRunId: origin.agentRunId };
  const transfer = { mint: token.mint, to: to.address, amount: value };
  const record = { kind: "transfer", direction: "outgoing", signer: "ai_agent", tokenId: token.id, amount: value, counterpartyAddress: to.address, contactId: to.contactId, memo: request.memo } as const;
  const pay = (demo: boolean) =>
    sendWithAiKey(wallet, key, record, { mint: token.mint, to: to.address, injectionSuspected: demo }, (aiKey) =>
      transferToken(chain(), { ...transfer, account: wallet.accountAddress, aiKey, skipPreflight: demo }),
    );
  if (saved && withinLimit) return toOutcome(await pay(false), amount, to);

  // More than the whole daily limit can never pass the chain, whatever was spent today — safe to let it try.
  if (!saved && !origin.unattended && demoMode() && room !== null && value > room.perPeriod) return toOutcome(await pay(true), amount, to);
  if (origin.unattended) {
    return saved
      ? refused("limit_exceeded", `Over what the AI may still spend today (${show(room?.remaining ?? 0n)}).`, amount, to)
      : refused("destination_not_allowed", "This address is not one of your saved contacts.", amount, to);
  }

  const warnings: Warning[] = [];
  if (!saved) {
    const [paid] = await db
      .select({ id: transactions.id })
      .from(transactions)
      .where(and(eq(transactions.userId, userId), eq(transactions.counterpartyAddress, to.address), eq(transactions.direction, "outgoing"), eq(transactions.status, "confirmed")))
      .limit(1);
    warnings.push(warn("not_in_allowlist", "danger", "This address is not one of your saved contacts."));
    if (!paid) warnings.push(warn("first_time_recipient", "warning", "You have never paid this address."));
  }
  if (!withinLimit) warnings.push(warn("exceeds_allowance", "warning", room ? `Over what the AI may still spend today (${show(room.remaining)}).` : "The AI has no spending allowance yet."));
  if (value >= balance) warnings.push(warn("drains_balance", "danger", "This sends your whole balance."));
  const approval = await requestApprovalOnce({
    userId,
    walletId: wallet.id,
    payload: { kind: "payment", to, amount, memo: request.memo },
    reason: saved ? "over the daily allowance" : "first-time recipient",
    requestedVia: "chat",
    simulation: await preview(wallet, (device) => simulateTransfer(chain(), wallet.accountAddress, device, transfer), [{ token: amount.token, delta: (-value).toString() }], null, warnings),
    agentRunId: origin.agentRunId,
    requestKey: request.idempotencyKey,
  });
  return { kind: "approval_required", approval };
}
