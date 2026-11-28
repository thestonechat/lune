/**
 * A second owner device, started from either side. Keys never leave a device: the new one makes its own key, an owner
 * signs it onto the account (an `add_signer` approval), and the new device then receives its session.
 *
 *   "Add a device": a device that owns the wallet shows a QR code and the new phone opens it.
 *     owner       createPairing               → one-time code
 *     new phone   claimOptions / claimPairing → passkey registered, approval opened, claim token returned
 *   "I already have Lune": the new device shows a short code and a device that owns the wallet takes it.
 *     new device  createJoin                  → its key is kept with the code, join token returned
 *     owner       readJoin / acceptJoin / rejectJoin → sees who is asking; accepting opens the approval
 *     new device  cancelJoin                  → takes its request back
 *   From there both are the same row of `pairing_codes`:
 *     owner       readPairing                 → signs the approval (approvals.ts)
 *     new device  claimStatus                 → receives its session once its key is on the account
 */
import { randomBytes } from "node:crypto";
import {
  JOIN_CODE_ALPHABET,
  type Join,
  type JoinAccepted,
  type JoinAcceptRequest,
  type JoinCreated,
  type JoinRequest,
  type Pairing,
  type PairingClaimed,
  type PairingClaimOptions,
  type PairingClaimRequest,
  type PairingClaimStatus,
  type PairingCreated,
  type PairingStatus,
  UNNAMED_OWNER,
} from "@lune/core/contracts";
import { approvals, db, pairingCodes, passkeys, users, wallets, walletSigners } from "@lune/db";
import { and, eq, gt, inArray, isNotNull, isNull, ne, not, or, sql, type SQL } from "drizzle-orm";
import { z } from "zod";
import { createApproval, prepareApproval, readApproval, rejectApproval, type ApprovalRequest } from "./approvals";
import { ApiFailure, iso } from "./http";
import { activeOwner, verifyDeviceProof } from "./onboarding";
import { clientOf, rateLimit } from "./rate-limit";
import { createSession, newSecret, ownerSurface, sha256, type SessionContext } from "./session";
import { appUrl, loadWallet, type WalletRow } from "./wallet";
import { challengeOf, consumeChallenge, registrationOptions, verifyRegistration } from "./webauthn";

type Transaction = Parameters<Parameters<typeof db.transaction>[0]>[0];

const bytes = z.base64().transform((text): Buffer => Buffer.from(text, "base64"));
/**
 * A device that is not on a wallet yet. A join request keeps it in `pairing_codes.device` (bytes as base64) until an
 * owner takes the request into their wallet.
 */
const newDeviceSchema = z.object({
  kind: z.enum(["owner_device", "owner_passkey"]),
  /** As `wallet_signers.public_key` stores it. */
  publicKey: z.string(),
  label: z.string(),
  /** A passkey's registration, as `passkeys` stores it. */
  passkey: z.object({ credentialId: z.string(), publicKeyCose: bytes, publicKeyP256: bytes, signCount: z.number(), transports: z.array(z.string()), backedUp: z.boolean() }).nullable(),
});
type NewDevice = z.output<typeof newDeviceSchema>;

async function pairingBy(which: SQL | undefined, missing = new ApiFailure("not_found", "No such pairing")) {
  const [row] = await db
    .select({ pairing: pairingCodes, device: { label: walletSigners.label, publicKey: walletSigners.publicKey }, approval: { status: approvals.status, expiresAt: approvals.expiresAt } })
    .from(pairingCodes)
    .leftJoin(walletSigners, eq(pairingCodes.signerId, walletSigners.id))
    .leftJoin(approvals, eq(pairingCodes.approvalId, approvals.id))
    .where(which);
  if (!row) throw missing;
  const status = statusOf(row.pairing, row.approval);
  // Rejected either way; `cancelled` says that the new device closed it itself.
  return { ...row, status, cancelled: status === "rejected" && row.pairing.cancelledAt !== null };
}

/** Until the code is taken its own clock counts; after that, whatever happened to the `add_signer` approval. */
function statusOf(pairing: typeof pairingCodes.$inferSelect, approval: { status: (typeof approvals.$inferSelect)["status"]; expiresAt: string } | null): PairingStatus {
  const past = (timestamp: string) => new Date(timestamp) < new Date();
  if (!pairing.claimedAt) return pairing.rejectedAt ? "rejected" : past(pairing.expiresAt) ? "expired" : "pending";
  if (approval?.status === "executed") return "completed";
  if (approval?.status === "rejected" || approval?.status === "failed") return "rejected";
  if (approval?.status === "expired" || (approval?.status === "pending" && past(approval.expiresAt))) return "expired";
  return "claimed";
}

/** Nobody has taken the code yet. Taking it is one UPDATE under this condition, so it happens once. */
const untaken = and(isNull(pairingCodes.claimedAt), isNull(pairingCodes.rejectedAt), gt(pairingCodes.expiresAt, sql`now()`));

type Taking = {
  /** What the taking side adds to the row: the new phone its poll token (pairing), the owner their wallet (join). */
  set: { claimTokenHash: Buffer } | { userId: string };
  wallet: WalletRow;
  device: NewDevice;
  /** How the `add_signer` approval reads to the owner. */
  ask: Pick<ApprovalRequest, "reason" | "requestedVia"> & { requestedByNewDevice?: true };
  /** Runs in the same transaction: the code is used up only if this succeeds too. */
  also?: (tx: Transaction) => Promise<void>;
};

/**
 * The key belongs to the wallet of this row, or is about to: an owner can still sign it on (the request to add it is
 * open, or its transaction is on its way). Any other row is a request that came to nothing.
 */
const held = sql`(${walletSigners.state} in ('active', 'pending_remove') or (${walletSigners.state} = 'pending_add' and exists (
  select 1 from ${approvals}
  where ${approvals.walletId} = ${walletSigners.walletId} and ${approvals.kind} = 'add_signer' and ${approvals.payload} ->> 'publicKey' = ${walletSigners.publicKey}
    and (${approvals.status} = 'approved' or (${approvals.status} = 'pending' and ${approvals.expiresAt} > now()))
)))`;

/**
 * Wallet and new key are both known from here on. The key is recorded as a signer without any power, and an owner
 * is asked to sign it onto the account.
 */
async function take(id: string, { set, wallet, device, ask, also }: Taking): Promise<void> {
  const signerId = await db.transaction(async (tx) => {
    const taken = await tx
      .update(pairingCodes)
      .set({ ...set, claimedAt: sql`now()` })
      .where(and(eq(pairingCodes.id, id), untaken))
      .returning({ id: pairingCodes.id });
    if (!taken.length) throw new ApiFailure("conflict", "This code was already used");
    await also?.(tx);
    // One key, one wallet: signing in finds the wallet by the key.
    const [elsewhere] = await tx
      .select({ id: walletSigners.id })
      .from(walletSigners)
      .where(and(eq(walletSigners.publicKey, device.publicKey), ne(walletSigners.walletId, wallet.id), held))
      .limit(1);
    if (elsewhere) throw new ApiFailure("conflict", "This key already has a wallet — sign in instead");
    const [saved] = device.passkey ? await tx.insert(passkeys).values({ ...device.passkey, userId: wallet.userId, deviceName: device.label }).returning({ id: passkeys.id }) : [];
    // A device that asks again comes with the same key: the entry of its earlier request is taken up again.
    const [signer] = await tx
      .insert(walletSigners)
      .values({ walletId: wallet.id, kind: device.kind, publicKey: device.publicKey, passkeyId: saved?.id, state: "pending_add", label: device.label })
      .onConflictDoUpdate({ target: [walletSigners.walletId, walletSigners.publicKey], set: { state: "pending_add", label: device.label, passkeyId: saved?.id }, setWhere: not(held) })
      .returning({ id: walletSigners.id });
    if (!signer) throw new ApiFailure("conflict", "This device is already on the wallet, or waiting to be added");
    return signer.id;
  });
  const approval = await createApproval({
    userId: wallet.userId,
    walletId: wallet.id,
    payload: { kind: "add_signer", signerKind: device.kind, label: device.label, publicKey: device.publicKey, requestedByNewDevice: ask.requestedByNewDevice },
    reason: ask.reason,
    requestedVia: ask.requestedVia,
  });
  await db.update(pairingCodes).set({ signerId, approvalId: approval.id }).where(eq(pairingCodes.id, id));
}

// ── "Add a device": started on a device that owns the wallet ─────────────────

/** A code that an owner's device is showing and a new phone can still claim. */
async function openCode(code: string) {
  const [pairing] = await db
    .select({ id: pairingCodes.id, userId: pairingCodes.userId, expiresAt: pairingCodes.expiresAt })
    .from(pairingCodes)
    .where(and(eq(pairingCodes.codeHash, sha256(code)), isNotNull(pairingCodes.userId), isNull(pairingCodes.consumedAt), untaken));
  if (!pairing?.userId) throw new ApiFailure("expired", "This code has expired or was already used — show a new one");
  return { ...pairing, userId: pairing.userId };
}

export async function createPairing(session: SessionContext): Promise<PairingCreated> {
  ownerSurface(session);
  const code = newSecret();
  const [row] = await db
    .insert(pairingCodes)
    .values({ userId: session.userId, kind: "web", codeHash: sha256(code) })
    .returning({ id: pairingCodes.id, expiresAt: pairingCodes.expiresAt });
  if (!row) throw new Error("Pairing was not created");
  return { id: row.id, url: new URL(`/pair/${code}`, appUrl()).toString(), expiresAt: iso(row.expiresAt) };
}

async function nameOf(userId: string): Promise<string> {
  const [user] = await db.select({ displayName: users.displayName }).from(users).where(eq(users.id, userId));
  if (!user) throw new ApiFailure("not_found", "No such pairing");
  return user.displayName;
}

export async function claimOptions(code: string): Promise<PairingClaimOptions> {
  const pairing = await openCode(code);
  const displayName = await nameOf(pairing.userId);
  // The QR code is on an owner's device: the extension when the wallet has one, otherwise the phone it was made on.
  const [device] = await db
    .select({ label: walletSigners.label })
    .from(walletSigners)
    .innerJoin(wallets, eq(walletSigners.walletId, wallets.id))
    .where(and(eq(wallets.userId, pairing.userId), inArray(walletSigners.kind, ["owner_device", "owner_passkey"]), eq(walletSigners.state, "active")))
    .orderBy(sql`${walletSigners.kind} = 'owner_device' desc`, walletSigners.roleIndex)
    .limit(1);
  return {
    displayName: displayName === UNNAMED_OWNER ? null : displayName,
    browser: device?.label || null,
    expiresAt: iso(pairing.expiresAt),
    options: await registrationOptions("add_device", displayName, pairing.userId),
  };
}

export async function claimPairing(input: PairingClaimRequest): Promise<PairingClaimed> {
  const pairing = await openCode(input.code);
  const passkey = await verifyRegistration(input.registration, "add_device");
  const claimToken = newSecret();
  await take(pairing.id, {
    set: { claimTokenHash: sha256(claimToken) },
    wallet: await loadWallet(pairing.userId),
    device: { kind: "owner_passkey", publicKey: passkey.publicKeyP256.toString("hex"), label: input.label, passkey },
    ask: { reason: "Add this phone as an owner of your wallet", requestedVia: "extension" },
    also: (tx) => consumeChallenge(challengeOf(input.registration.response), "add_device", tx),
  });
  return { claimToken, status: "claimed" };
}

// ── "I already have Lune": started on the new device ─────────────────────────

const joinCode = () => Array.from(randomBytes(8), (byte) => JOIN_CODE_ALPHABET[byte & 31]).join("");
const codeGone = () => new ApiFailure("expired", "This code has expired or was already used. Ask for a new one on the new device.");

/** The new device's key, once the device has shown that it holds it. */
async function provenDevice({ owner, label }: JoinRequest): Promise<NewDevice> {
  if (owner.type === "device") {
    await verifyDeviceProof(owner);
    return { kind: "owner_device", publicKey: owner.publicKey, label, passkey: null };
  }
  const passkey = await verifyRegistration(owner.registration, "add_device");
  return { kind: "owner_passkey", publicKey: passkey.publicKeyP256.toString("hex"), label, passkey };
}

export async function createJoin(input: JoinRequest, request: Request): Promise<JoinCreated> {
  await rateLimit(`join:create:${clientOf(request)}`, 30, 600);
  const { passkey, ...device } = await provenDevice(input);
  if ((await activeOwner(device.publicKey)).length) throw new ApiFailure("conflict", "This key already has a wallet — sign in instead");
  const code = joinCode();
  const joinToken = newSecret();
  const waiting: z.input<typeof newDeviceSchema> = {
    ...device,
    passkey: passkey && { ...passkey, publicKeyCose: passkey.publicKeyCose.toString("base64"), publicKeyP256: passkey.publicKeyP256.toString("base64") },
  };
  const expiresAt = await db.transaction(async (tx) => {
    if (input.owner.type === "passkey") await consumeChallenge(challengeOf(input.owner.registration.response), "add_device", tx);
    const [row] = await tx
      .insert(pairingCodes)
      .values({ kind: passkey ? "web" : "extension", codeHash: sha256(code), claimTokenHash: sha256(joinToken), device: waiting })
      .returning({ expiresAt: pairingCodes.expiresAt });
    if (!row) throw new Error("Join request was not created");
    return row.expiresAt;
  });
  return { code, url: new URL(`/link/${code}`, appUrl()).toString(), joinToken, publicKey: device.publicKey, expiresAt: iso(expiresAt) };
}

/** Every call that takes a join code: from an owner's own app, and not often enough to try codes out. */
async function codeHolder(session: SessionContext): Promise<"web" | "extension"> {
  const surface = ownerSurface(session);
  await rateLimit(`join:code:${session.userId}`, 30, 600);
  return surface;
}

/** A join request as a wallet's owner may see it: one that nobody took yet, or one that this user took. */
async function joinBy(userId: string, code: string) {
  const row = await pairingBy(and(eq(pairingCodes.codeHash, sha256(code)), isNotNull(pairingCodes.device), or(isNull(pairingCodes.userId), eq(pairingCodes.userId, userId))), codeGone());
  if (!row.pairing.claimedAt && row.status === "expired") throw codeGone();
  return row;
}

function toJoin({ pairing, approval, status, cancelled }: Awaited<ReturnType<typeof joinBy>>): Join {
  const { kind, publicKey, label } = newDeviceSchema.parse(pairing.device);
  return {
    id: pairing.id,
    status,
    cancelled,
    device: { label, kind, publicKey },
    createdAt: iso(pairing.createdAt),
    expiresAt: iso(approval?.expiresAt ?? pairing.expiresAt),
    approvalId: pairing.approvalId,
  };
}

export async function readJoin(session: SessionContext, code: string): Promise<Join> {
  await codeHolder(session);
  return toJoin(await joinBy(session.userId, code));
}

/**
 * Takes the request into this owner's wallet. Nothing is granted yet: that is the approval this opens. With `signer`
 * the approval comes prepared for that key, so the owner's device can sign it at once.
 */
export async function acceptJoin(session: SessionContext, code: string, { signer }: JoinAcceptRequest): Promise<JoinAccepted> {
  const requestedVia = await codeHolder(session);
  const { pairing, status } = await joinBy(session.userId, code);
  // Accepted before (a second tap): the approval it opened is still the one to sign.
  if (!pairing.claimedAt) {
    if (status !== "pending") throw new ApiFailure("conflict", "This request was rejected");
    const device = newDeviceSchema.parse(pairing.device);
    // The name is the new device's own word for itself, so it comes after ours and in quotes.
    const reason = `A device asked to join this wallet. Approve only if you started this yourself, just now, on your own device: it gets full control of your money. It calls itself "${device.label}".`;
    await take(pairing.id, { set: { userId: session.userId }, wallet: await loadWallet(session.userId), device, ask: { reason, requestedVia, requestedByNewDevice: true } });
  }
  const join = toJoin(await joinBy(session.userId, code));
  if (!join.approvalId) throw new ApiFailure("conflict", "This request can no longer be approved. Ask for a new code on the new device.");
  const [approval, sign] = await Promise.all([
    readApproval(session.userId, join.approvalId),
    signer && join.status === "claimed" ? prepareApproval(session.userId, join.approvalId, signer) : undefined,
  ]);
  return { ...join, approval, sign };
}

export async function rejectJoin(session: SessionContext, code: string): Promise<Join> {
  await codeHolder(session);
  const { pairing, status } = await joinBy(session.userId, code);
  if (status === "claimed" && pairing.approvalId) {
    await rejectApproval(session.userId, pairing.approvalId);
  } else {
    const rejected = await db
      .update(pairingCodes)
      .set({ rejectedAt: sql`now()` })
      .where(and(eq(pairingCodes.id, pairing.id), untaken))
      .returning({ id: pairingCodes.id });
    if (!rejected.length) throw new ApiFailure("conflict", `This request is already ${status}`);
  }
  return toJoin(await joinBy(session.userId, code));
}

/**
 * The new device takes its request back. A code nobody took is closed; one that an owner accepted has its approval
 * rejected, which takes it off the owners' lists. Once an owner has signed there is nothing left to take back.
 */
export async function cancelJoin(joinToken: string): Promise<PairingClaimStatus> {
  const mine = and(eq(pairingCodes.claimTokenHash, sha256(joinToken)), isNotNull(pairingCodes.device));
  await db.update(pairingCodes).set({ rejectedAt: sql`now()`, cancelledAt: sql`now()` }).where(and(mine, untaken));
  const { pairing, status, cancelled } = await pairingBy(mine, new ApiFailure("not_found", "No such request"));
  if (status === "completed") throw new ApiFailure("conflict", "An owner has already added this device to their wallet");
  if (status !== "claimed" || !pairing.userId || !pairing.approvalId) return { status, session: null, cancelled };
  await rejectApproval(pairing.userId, pairing.approvalId, "The device withdrew its request.");
  await db.update(pairingCodes).set({ cancelledAt: sql`now()` }).where(eq(pairingCodes.id, pairing.id));
  return { status: "rejected", session: null, cancelled: true };
}

// ── Both ─────────────────────────────────────────────────────────────────────

export async function readPairing(userId: string, id: string): Promise<Pairing> {
  const { pairing, device, status } = await pairingBy(and(eq(pairingCodes.id, id), eq(pairingCodes.userId, userId)));
  return {
    id: pairing.id,
    status,
    device: device ? { label: device.label ?? "New device", publicKey: device.publicKey } : null,
    approvalId: pairing.approvalId,
    expiresAt: iso(pairing.expiresAt),
  };
}

/**
 * The new device's poll. It learns whose wallet took it as soon as one did, and its session is created, once, when
 * its key has become an owner.
 */
export async function claimStatus(claimToken: string, request: Request): Promise<PairingClaimStatus> {
  const { pairing, device, status, cancelled } = await pairingBy(eq(pairingCodes.claimTokenHash, sha256(claimToken)));
  if (!pairing.userId) return { status, session: null, cancelled };
  const [name, { vaultAddress }] = await Promise.all([nameOf(pairing.userId), loadWallet(pairing.userId)]);
  const waiting = { status, session: null, cancelled, wallet: { displayName: name === UNNAMED_OWNER ? null : name, vaultAddress } };
  if (status !== "completed") return waiting;
  const first = await db
    .update(pairingCodes)
    .set({ consumedAt: sql`now()` })
    .where(and(eq(pairingCodes.id, pairing.id), isNull(pairingCodes.consumedAt)))
    .returning({ id: pairingCodes.id });
  if (!first.length) return waiting;
  const session = await createSession(pairing.userId, pairing.kind, device?.label ?? null, request);
  await db.update(pairingCodes).set({ sessionId: session.session.id }).where(eq(pairingCodes.id, pairing.id));
  return { ...waiting, session };
}
