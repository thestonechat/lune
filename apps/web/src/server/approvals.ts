/**
 * Approvals: everything that waits for an owner.
 *
 *   prepare  — at the moment the owner taps Approve: build what their key has to sign (a transaction for payments,
 *              the allowance and signers; a confirmation text for contact changes) and remember which key it is for.
 *   submit   — the signature comes back: send the transaction, or verify the confirmation, then update our records.
 *   reject   — the owner says no.
 * Every status change is broadcast on `approval:<id>`; clients also poll GET /api/approvals/:id.
 */
import { publishApprovalUpdate } from "@lune/agent";
import {
  approvalPayloadSchema,
  ownerConfirmationMessage,
  simulationSchema,
  type AllowanceUpdateRequest,
  type Approval,
  type ApprovalPayload,
  type ApprovalStatus,
  type OwnerSigner,
  type OwnerSignature,
  type OwnerSignRequest,
  type RequestSource,
  type Simulation,
} from "@lune/core/contracts";
import { buildOwnerAction, explorerUrl, findOutcome, submitOwnerAction, UnconfirmedError, verifyDeviceSignature, type LandedOutcome, type OwnerProof } from "@lune/core/solana";
import { asSolanaAddress, type SolanaAddress, type SolanaSignature } from "@lune/core/types";
import { allowances, approvals, db, passkeys, transactions, walletSigners } from "@lune/db";
import { and, desc, eq, gt, inArray, isNotNull, lt, sql, type SQL } from "drizzle-orm";
import { z } from "zod";
import { applyApproval, dropApproval, isConfirmation, ownerActionFor, recordTransaction, settleTransaction, type Decision } from "./approval-effects";
import { ApiFailure, cutShortBefore, fromNow, insist, iso, isoOrNull, notConfirmedYet } from "./http";
import { broadcast } from "./realtime";
import { ownerSurface, sha256, type SessionContext } from "./session";
import { appUrl, chain, defaultToken, loadWallet, ownerKeyOf, toToken, type SignerRow } from "./wallet";
import { requestOptions, verifyAssertion, type PasskeyRow } from "./webauthn";

type ApprovalRow = typeof approvals.$inferSelect;
type Owner = { signer: SignerRow; passkey: PasskeyRow | null };

/** `approvals.owner_challenge`: which owner key "prepare" was for, and the on-chain challenge (null for a confirmation). */
const preparedSchema = z.object({
  signerId: z.uuid(),
  challenge: z
    .discriminatedUnion("type", [
      z.object({ type: z.literal("device"), message: z.string() }),
      z.object({ type: z.literal("passkey"), challenge: z.string(), slot: z.number() }),
    ])
    .nullable(),
});

function toApproval(row: ApprovalRow, signature: SolanaSignature | null): Approval {
  const lapsed = row.status === "pending" && new Date(row.expiresAt) < new Date();
  return {
    id: row.id,
    status: lapsed ? "expired" : row.status,
    payload: approvalPayloadSchema.parse(row.payload),
    reason: row.reason,
    requestedVia: row.requestedVia,
    simulation: row.simulation === null ? null : simulationSchema.parse(row.simulation),
    url: new URL(`/approve/${row.id}`, appUrl()).toString(),
    createdAt: iso(row.createdAt),
    expiresAt: iso(row.expiresAt),
    decidedAt: isoOrNull(row.decidedAt),
    signature,
    explorerUrl: signature ? explorerUrl("tx", signature, chain().network) : null,
    error: row.error,
  };
}

async function signaturesOf(ids: string[]): Promise<Map<string, SolanaSignature>> {
  if (!ids.length) return new Map();
  const rows = await db
    .select({ approvalId: transactions.approvalId, signature: transactions.signature })
    .from(transactions)
    .where(and(inArray(transactions.approvalId, ids), isNotNull(transactions.signature)));
  return new Map(rows.flatMap((row) => (row.approvalId && row.signature ? [[row.approvalId, row.signature] as const] : [])));
}

async function ownRow(userId: string, id: string): Promise<ApprovalRow> {
  const [row] = await db.select().from(approvals).where(and(eq(approvals.id, id), eq(approvals.userId, userId)));
  if (!row) throw new ApiFailure("not_found", "No such request");
  return row;
}

async function pendingRow(userId: string, id: string): Promise<ApprovalRow> {
  const row = await ownRow(userId, id);
  if (row.status !== "pending") throw new ApiFailure("conflict", `This request was already ${row.status}`);
  if (new Date(row.expiresAt) < new Date()) throw new ApiFailure("expired", "This request has expired");
  return row;
}

/** An active owner key of the wallet (device key or passkey), picked by `which`. */
async function ownerBy(walletId: string, which: SQL): Promise<Owner> {
  const [owner] = await db
    .select({ signer: walletSigners, passkey: passkeys })
    .from(walletSigners)
    .leftJoin(passkeys, eq(walletSigners.passkeyId, passkeys.id))
    .where(and(eq(walletSigners.walletId, walletId), eq(walletSigners.state, "active"), inArray(walletSigners.kind, ["owner_device", "owner_passkey"]), which));
  if (!owner) throw new ApiFailure("forbidden", "This key is not an owner of the wallet");
  return owner;
}

/** Live update for whoever watches this approval (`approval:<id>`) and for the owner's own devices (`user:<id>`). */
const announce = ({ id, userId }: ApprovalRow, status: ApprovalStatus) =>
  Promise.all([broadcast(`approval:${id}`, "status", { id, status }), broadcast(`user:${userId}`, "approval", { id, status })]);

export type ApprovalRequest = {
  userId: string;
  walletId: string;
  payload: ApprovalPayload;
  reason: string | null;
  requestedVia: RequestSource;
  /** What signing it will do, simulated now; shown to the owner before they sign. */
  simulation?: Simulation;
  /** The chat run that asked, so its approval card can follow the decision. */
  agentRunId?: string | null;
  /** What identifies the asking call (`<conversation>:<tool call>`, or a rule's period): see `findApprovalRequest`. */
  requestKey?: string;
};

/** The server decides when the owner must be asked; `requestedVia` records where the request came from. */
export async function createApproval(input: ApprovalRequest): Promise<Approval> {
  const [row] = await db
    .insert(approvals)
    .values({ ...input, kind: input.payload.kind })
    .returning();
  if (!row) throw new Error("Approval was not created");
  await announce(row, "pending");
  return toApproval(row, null);
}

/** The approval a call already filed, whatever became of it: the same call arriving again must not file a second one. */
export async function findApprovalRequest(userId: string, requestKey: string): Promise<Approval | null> {
  const [filed] = await db.select().from(approvals).where(and(eq(approvals.userId, userId), eq(approvals.requestKey, requestKey)));
  return filed ? toApproval(filed, (await signaturesOf([filed.id])).get(filed.id) ?? null) : null;
}

/** An identical request still waiting for the owner is not put to them twice; the chat that asked last follows it. */
export async function requestApprovalOnce(input: ApprovalRequest): Promise<Approval> {
  const [waiting] = await db
    .update(approvals)
    .set({ agentRunId: input.agentRunId ?? sql`${approvals.agentRunId}` })
    .where(
      and(
        eq(approvals.userId, input.userId),
        eq(approvals.status, "pending"),
        gt(approvals.expiresAt, sql`now()`),
        sql`${approvals.payload} = ${JSON.stringify(input.payload)}::jsonb`,
      ),
    )
    .returning();
  return waiting ? toApproval(waiting, null) : createApproval(input);
}

/** PUT /api/allowance: changing what the AI may spend is itself an owner-signed action. */
export async function requestAllowance(session: SessionContext, input: AllowanceUpdateRequest): Promise<Approval> {
  const requestedVia = ownerSurface(session);
  const wallet = await loadWallet(session.userId);
  const token = await defaultToken();
  const [current] = await db
    .select({ periodLimit: allowances.periodLimit })
    .from(allowances)
    .where(and(eq(allowances.walletId, wallet.id), eq(allowances.tokenId, token.id), eq(allowances.state, "active")));
  return createApproval({
    userId: session.userId,
    walletId: wallet.id,
    payload: { kind: "update_allowance", token: toToken(token), previousPeriodLimit: current?.periodLimit.toString() ?? null, periodLimit: input.periodLimit, periodSeconds: input.periodSeconds },
    reason: null,
    requestedVia,
  });
}

export async function listApprovals(userId: string, status?: ApprovalStatus): Promise<Approval[]> {
  const rows = await db
    .select()
    .from(approvals)
    .where(and(eq(approvals.userId, userId), status && status !== "expired" ? eq(approvals.status, status) : undefined))
    .orderBy(desc(approvals.createdAt))
    .limit(50);
  const signatures = await signaturesOf(rows.map((row) => row.id));
  return rows.map((row) => toApproval(row, signatures.get(row.id) ?? null)).filter((approval) => !status || approval.status === status);
}

export async function readApproval(userId: string, id: string): Promise<Approval> {
  return toApproval(await ownRow(userId, id), (await signaturesOf([id])).get(id) ?? null);
}

export async function prepareApproval(userId: string, id: string, which: OwnerSigner): Promise<OwnerSignRequest> {
  const row = await pendingRow(userId, id);
  const wallet = await loadWallet(userId);
  const owner = await ownerBy(wallet.id, which.type === "device" ? eq(walletSigners.publicKey, which.publicKey) : eq(passkeys.credentialId, which.credentialId));
  const payload = approvalPayloadSchema.parse(row.payload);
  const challenge = isConfirmation(payload)
    ? null
    : await buildOwnerAction(chain(), { account: wallet.accountAddress, owner: ownerKeyOf(owner.signer), action: await ownerActionFor(wallet, payload) });
  await db
    .update(approvals)
    .set({ ownerChallenge: { signerId: owner.signer.id, challenge } satisfies z.infer<typeof preparedSchema> })
    .where(eq(approvals.id, id));

  const confirmation = ownerConfirmationMessage(id);
  if (!owner.passkey) {
    // A transaction message carries a recent blockhash: about a minute to sign and submit.
    const message = challenge?.type === "device" ? challenge.message : Buffer.from(confirmation).toString("base64");
    return { type: "device", id, message, expiresAt: challenge ? fromNow(60) : iso(row.expiresAt) };
  }
  const toSign = challenge?.type === "passkey" ? challenge.challenge : sha256(confirmation).toString("base64url");
  return { type: "passkey", id, options: requestOptions(toSign, owner.passkey.credentialId), expiresAt: challenge ? fromNow(600) : iso(row.expiresAt) };
}

/** A confirmation is checked here; the owner key signed `lune:confirm:<id>` (device) or its SHA-256 as the challenge (passkey). */
async function verifyConfirmation(id: string, owner: Owner, proof: OwnerSignature): Promise<void> {
  const text = ownerConfirmationMessage(id);
  if (proof.type === "passkey" && owner.passkey?.credentialId === proof.assertion.id) {
    return verifyAssertion(proof.assertion, owner.passkey, sha256(text).toString("base64url"));
  }
  const valid =
    proof.type === "device" && !owner.passkey && verifyDeviceSignature(asSolanaAddress(owner.signer.publicKey), Buffer.from(text), Buffer.from(proof.signature, "base64"));
  if (!valid) throw new ApiFailure("unauthorized", "The signature does not match this request");
}

function chainProof(owner: Owner, proof: OwnerSignature): OwnerProof {
  if (proof.type === "device" && !owner.passkey) return { type: "device", signature: proof.signature };
  if (proof.type === "passkey" && owner.passkey?.credentialId === proof.assertion.id) return { type: "passkey", assertion: proof.assertion.response };
  throw new ApiFailure("invalid_request", "This signature is not from the key the request was prepared for");
}

/** Moves an approval from `from` to its final status — only from there, so two decisions racing cannot both stand. */
async function finish(row: ApprovalRow, from: "pending" | "approved", status: "executed" | "failed" | "rejected", error: string | null, signature: SolanaSignature | null): Promise<Approval> {
  const [updated] = await db
    .update(approvals)
    .set({ status, error, decidedAt: sql`now()` })
    .where(and(eq(approvals.id, row.id), eq(approvals.status, from)))
    .returning();
  if (!updated) throw new ApiFailure("conflict", "This request was already decided");
  const approval = toApproval(updated, signature);
  // Telling whoever watches, and the chat that asked (its card updates in place): never worth failing the decision over.
  await Promise.all([
    announce(row, status).catch((error: unknown) => console.warn(`Live update for approval ${row.id} failed`, error)),
    publishApprovalUpdate(approval, row.agentRunId).catch((error: unknown) => console.warn(`Chat update for approval ${row.id} failed`, error)),
  ]);
  return approval;
}

export async function submitApproval(userId: string, id: string, proof: OwnerSignature): Promise<Approval> {
  const row = await pendingRow(userId, id);
  const prepared = preparedSchema.safeParse(row.ownerChallenge);
  if (!prepared.success) throw new ApiFailure("conflict", "Prepare this request before submitting it");
  const wallet = await loadWallet(userId);
  const owner = await ownerBy(wallet.id, eq(walletSigners.id, prepared.data.signerId));
  const payload = approvalPayloadSchema.parse(row.payload);
  const decision: Decision = { approvalId: id, userId, wallet, decidedBy: owner.signer.id };

  // Claim it first, so two devices approving at once cannot both carry it out.
  const claimed = await db
    .update(approvals)
    .set({ status: "approved", decidedAt: sql`now()`, decidedBySignerId: owner.signer.id })
    .where(and(eq(approvals.id, id), eq(approvals.status, "pending")))
    .returning({ id: approvals.id });
  if (!claimed.length) throw new ApiFailure("conflict", "This request was already decided");

  let landed: LandedOutcome | null = null;
  try {
    if (prepared.data.challenge) {
      const request = { account: wallet.accountAddress, owner: ownerKeyOf(owner.signer), action: await ownerActionFor(wallet, payload) };
      // On record before it goes out: whatever cuts this request short, the approval has a transaction to be settled by.
      const outcome = await submitOwnerAction(chain(), request, prepared.data.challenge, chainProof(owner, proof), { beforeSend: (signature) => recordTransaction(payload, decision, signature) });
      if (outcome.status === "rejected") throw new ApiFailure("conflict", `The network would not accept this: ${outcome.failure.message}`);
      landed = outcome;
    } else {
      await verifyConfirmation(id, owner, proof);
    }
  } catch (error) {
    // Sent, and whether it landed is not known: it stays approved, so that it cannot be signed a second time, until
    // the chain has been asked again (`settleApproved`).
    if (error instanceof UnconfirmedError && !error.expired) throw notConfirmedYet();
    // Nothing was sent, or what was sent can no longer land: the owner can try again.
    await reopen(id);
    throw error;
  }
  return conclude(row, payload, decision, landed);
}

/** Back to waiting for the owner: nothing was sent for it, or what was sent did not land and no longer can. */
async function reopen(id: string): Promise<void> {
  await db.update(transactions).set({ status: "dropped", signature: null }).where(and(eq(transactions.approvalId, id), eq(transactions.status, "submitted")));
  await db.update(approvals).set({ status: "pending", decidedAt: null, decidedBySignerId: null }).where(and(eq(approvals.id, id), eq(approvals.status, "approved")));
}

/**
 * What became of an approved request is known — `landed` is its transaction on-chain, null for a confirmation,
 * which sends none: our records follow, and the approval is closed. Where money has moved the record has to be
 * written, so those steps get a second try; an approval still left open is picked up by `settleApproved`.
 */
async function conclude(row: ApprovalRow, payload: ApprovalPayload, decision: Decision, landed: LandedOutcome | null): Promise<Approval> {
  const signature = landed?.signature ?? null;
  const failure = landed?.status === "failed" ? landed.failure : null;
  const { userId, wallet } = decision;
  const close = () => finish(row, "approved", failure ? "failed" : "executed", failure?.message ?? null, signature);
  if (!landed) {
    await applyApproval(payload, decision, null);
    return close();
  }
  await insist(`Recording the transaction of approval ${row.id}`, () => settleTransaction(wallet, landed));
  await insist(`Carrying approval ${row.id} over to the records`, () => (failure ? dropApproval(payload, userId, wallet) : applyApproval(payload, decision, signature)));
  return insist(`Closing approval ${row.id}`, close);
}

/**
 * Approvals left `approved`: the request carrying one out was cut short, or could not learn whether its transaction
 * landed. The chain is asked what became of that transaction and the approval is closed accordingly — or handed
 * back to the owner, when nothing was sent or what was sent can no longer land. Called on the schedule.
 */
export async function settleApproved(): Promise<void> {
  const open = await db
    .select()
    .from(approvals)
    .where(and(eq(approvals.status, "approved"), lt(approvals.decidedAt, cutShortBefore())))
    .limit(20);
  for (const row of open) {
    try {
      const [sent] = await db
        .select({ signature: transactions.signature })
        .from(transactions)
        .where(and(eq(transactions.approvalId, row.id), isNotNull(transactions.signature)))
        .orderBy(desc(transactions.createdAt))
        .limit(1);
      const landed = sent?.signature ? await findOutcome(chain(), sent.signature) : null;
      if (landed && row.decidedBySignerId) {
        await conclude(row, approvalPayloadSchema.parse(row.payload), { approvalId: row.id, userId: row.userId, wallet: await loadWallet(row.userId), decidedBy: row.decidedBySignerId }, landed);
      } else {
        await reopen(row.id);
      }
      console.warn(`[money] approval ${row.id} was left approved; ${landed ? `its transaction ${landed.status}` : "nothing landed, so it waits for the owner again"}`);
    } catch (error) {
      console.error(`[money] approval ${row.id} could not be settled`, error);
    }
  }
}

/** `why`: what the owners read when it was not one of them who ended it (whoever asked took the request back). */
export async function rejectApproval(userId: string, id: string, why: string | null = null): Promise<Approval> {
  const row = await pendingRow(userId, id);
  // Decided first, undone second: an owner approving on another device at this moment wins or loses cleanly.
  const approval = await finish(row, "pending", "rejected", why, null);
  await dropApproval(approvalPayloadSchema.parse(row.payload), userId, await loadWallet(userId));
  return approval;
}

/** A contact save asked for again replaces the one still waiting for the owner: only the latest can be confirmed. */
export async function withdrawContactSaves(userId: string, address: SolanaAddress): Promise<void> {
  const waiting = await db
    .select({ id: approvals.id })
    .from(approvals)
    .where(and(eq(approvals.userId, userId), eq(approvals.kind, "add_contact_address"), eq(approvals.status, "pending"), gt(approvals.expiresAt, sql`now()`), sql`${approvals.payload}->>'address' = ${address}`));
  for (const { id } of waiting) await rejectApproval(userId, id, "This address was saved again in a newer request.");
}
