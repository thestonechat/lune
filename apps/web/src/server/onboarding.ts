/**
 * Getting in: onboarding (first owner key → smart account, AI key, demo money) and signing in with an owner key.
 * Signing in proves "I hold an owner key of this wallet"; the session it yields still cannot move funds by itself.
 */
import { randomBytes } from "node:crypto";
import type { DeviceChallenge, DeviceLoginRequest, OnboardingRequest, OnboardingResponse, PasskeyAssertion, SessionToken } from "@lune/core/contracts";
import { parseUnits } from "@lune/core/contracts";
import { createAiKey, createSmartAccount, sendTokens, toAddress, verifyDeviceSignature, type OwnerKey } from "@lune/core/solana";
import { db, passkeys, transactions, users, wallets, walletSigners } from "@lune/db";
import { and, eq, inArray, sql } from "drizzle-orm";
import { createApproval } from "./approvals";
import { ApiFailure } from "./http";
import { createSession } from "./session";
import { chain, defaultToken, readMe, toToken } from "./wallet";
import { challengeOf, consumeChallenge, issueChallenge, passkeyByCredential, verifyAssertion, verifyRegistration, type NewPasskey } from "./webauthn";

/** What the AI may spend per day unless onboarding asks for another amount, and the demo money a new wallet starts with (whole tokens). */
const DEFAULT_DAILY_ALLOWANCE = "50";
const demoGrant = () => process.env.DEMO_GRANT_TUSD ?? "200";
const DAY_SECONDS = 86_400;

/** The wallet this key is an owner of, if any. */
export const activeOwner = (publicKey: string) =>
  db
    .select({ userId: wallets.userId, label: walletSigners.label })
    .from(walletSigners)
    .innerJoin(wallets, eq(walletSigners.walletId, wallets.id))
    .where(and(eq(walletSigners.publicKey, publicKey), eq(walletSigners.state, "active"), inArray(walletSigners.kind, ["owner_device", "owner_passkey"])))
    .limit(1);

/** The key that becomes role 0 of the new account; a passkey is verified against the challenge we issued. */
async function firstOwner(owner: OnboardingRequest["owner"]): Promise<{ owner: OwnerKey; passkey: NewPasskey | null }> {
  if (owner.type === "device") return { owner, passkey: null };
  const passkey = await verifyRegistration(owner.registration, "register");
  return { owner: { type: "passkey", publicKey: passkey.publicKeyP256.toString("hex") }, passkey };
}

export async function onboard(input: OnboardingRequest, request: Request): Promise<OnboardingResponse> {
  const { owner, passkey } = await firstOwner(input.owner);
  if ((await activeOwner(owner.publicKey)).length) throw new ApiFailure("conflict", "This key already has a wallet — sign in instead");

  const ctx = chain();
  const token = await defaultToken();
  const created = await createSmartAccount(ctx, owner);
  const grantAmount = parseUnits(demoGrant(), token.decimals);
  const grant = await sendTokens(ctx, ctx.feePayer, created.vault, token.mint, grantAmount);
  const aiKey = await createAiKey();

  const { userId, walletId } = await db.transaction(async (tx) => {
    if (input.owner.type === "passkey") await consumeChallenge(challengeOf(input.owner.registration.response), "register", tx);
    const [user] = await tx.insert(users).values({ displayName: input.displayName, onboardedAt: sql`now()` }).returning({ id: users.id });
    if (!user) throw new Error("User was not created");
    const [wallet] = await tx
      .insert(wallets)
      .values({ userId: user.id, network: ctx.network, program: "swig", accountAddress: created.account, vaultAddress: created.vault, status: "active", createTxSig: created.signature, activatedAt: sql`now()` })
      .returning({ id: wallets.id });
    if (!wallet) throw new Error("Wallet was not created");
    const [savedPasskey] = passkey ? await tx.insert(passkeys).values({ ...passkey, userId: user.id, deviceName: input.label }).returning({ id: passkeys.id }) : [];
    await tx.insert(walletSigners).values([
      // The first key is role 0 of the account: full access, permanent.
      { walletId: wallet.id, kind: passkey ? "owner_passkey" : "owner_device", publicKey: owner.publicKey, passkeyId: savedPasskey?.id, roleIndex: 0, state: "active", addTxSig: created.signature, label: input.label },
      // The AI key exists but has no role on the account until the owner signs its first allowance.
      { walletId: wallet.id, kind: "ai_agent", publicKey: aiKey.publicKey, secretCiphertext: aiKey.sealed, state: "pending_add", label: "Lune AI" },
    ]);
    const sent = { userId: user.id, walletId: wallet.id, signer: "server" as const, confirmedAt: sql`now()` };
    await tx.insert(transactions).values({ ...sent, kind: "account_create", direction: "internal", status: "confirmed", signature: created.signature });
    if (grant.status !== "rejected") {
      await tx.insert(transactions).values({
        ...sent,
        kind: "faucet_grant",
        direction: "incoming",
        status: grant.status,
        signature: grant.signature,
        tokenId: token.id,
        amount: grantAmount,
        counterpartyAddress: toAddress(ctx.feePayer.publicKey),
        errorMessage: grant.status === "failed" ? grant.failure.message : null,
      });
    }
    return { userId: user.id, walletId: wallet.id };
  });

  const approval = await createApproval({
    userId,
    walletId,
    payload: { kind: "update_allowance", token: toToken(token), previousPeriodLimit: null, periodLimit: input.periodLimit ?? parseUnits(DEFAULT_DAILY_ALLOWANCE, token.decimals).toString(), periodSeconds: DAY_SECONDS },
    reason: "Let Lune's AI spend up to this much per day on its own",
    requestedVia: passkey ? "web" : "extension",
  });
  const session = await createSession(userId, passkey ? "web" : "extension", input.label, request);
  return { session, me: await readMe(userId), approval };
}

/** A login challenge for a device key: a one-time text with a prefix no transaction can start with. */
export async function deviceChallenge(): Promise<DeviceChallenge> {
  const challenge = `lune:login:${randomBytes(24).toString("base64url")}`;
  const { expiresAt } = await issueChallenge(challenge, "login");
  return { challenge, expiresAt: new Date(expiresAt).toISOString() };
}

/** A device key shows that its holder is here by signing a one-time challenge: to sign in, or to ask to join a wallet. */
export async function verifyDeviceProof(input: DeviceLoginRequest): Promise<void> {
  await consumeChallenge(input.challenge, "login");
  if (!verifyDeviceSignature(input.publicKey, Buffer.from(input.challenge), Buffer.from(input.signature, "base64"))) {
    throw new ApiFailure("unauthorized", "The signature does not match this key");
  }
}

export async function deviceLogin(input: DeviceLoginRequest, request: Request): Promise<SessionToken> {
  await verifyDeviceProof(input);
  const [owner] = await activeOwner(input.publicKey);
  if (!owner) throw new ApiFailure("unauthorized", "This key has no wallet");
  return createSession(owner.userId, "extension", owner.label, request);
}

export async function passkeyLogin(assertion: PasskeyAssertion, request: Request): Promise<SessionToken> {
  const challenge = challengeOf(assertion.response);
  await consumeChallenge(challenge, "login");
  const passkey = await passkeyByCredential(assertion.id);
  if (!passkey) throw new ApiFailure("unauthorized", "This passkey is not known here");
  await verifyAssertion(assertion, passkey, challenge);
  const [owner] = await activeOwner(passkey.publicKeyP256.toString("hex"));
  if (!owner) throw new ApiFailure("unauthorized", "This passkey is not an owner of a wallet yet");
  return createSession(owner.userId, "web", owner.label, request);
}
