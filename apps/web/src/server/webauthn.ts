/**
 * Passkeys (WebAuthn, secp256r1). Registering one gives us its public key; the compressed form of that key is the
 * owner key the smart account knows. Assertions are verified here only when they are NOT transactions (sign-in,
 * owner confirmations) — a transaction's assertion is verified by the chain.
 */
import type { PasskeyAssertion, PasskeyRegistration } from "@lune/core/contracts";
import { db, passkeys, webauthnChallenges } from "@lune/db";
import {
  generateAuthenticationOptions,
  generateRegistrationOptions,
  verifyAuthenticationResponse,
  verifyRegistrationResponse,
  type AuthenticationResponseJSON,
  type RegistrationResponseJSON,
} from "@simplewebauthn/server";
import { convertCOSEtoPKCS } from "@simplewebauthn/server/helpers";
import { and, eq, gt, isNull, sql } from "drizzle-orm";
import { z } from "zod";
import { ApiFailure } from "./http";
import { appUrl } from "./wallet";

export type PasskeyRow = typeof passkeys.$inferSelect;
type Purpose = (typeof webauthnChallenges.$inferSelect)["purpose"];

/** ES256 = secp256r1, the only curve the smart account can verify. */
const ES256 = -7;
export const relyingParty = () => ({ id: appUrl().hostname, origin: appUrl().origin });

/** Remembers a challenge we handed out; it is good for one use within five minutes. */
export async function issueChallenge(challenge: string, purpose: Purpose, userId?: string): Promise<{ expiresAt: string }> {
  const [row] = await db.insert(webauthnChallenges).values({ challenge, purpose, userId }).returning({ expiresAt: webauthnChallenges.expiresAt });
  if (!row) throw new Error("Challenge was not stored");
  return row;
}

const usable = (challenge: string, purpose: Purpose) =>
  and(eq(webauthnChallenges.challenge, challenge), eq(webauthnChallenges.purpose, purpose), isNull(webauthnChallenges.usedAt), gt(webauthnChallenges.expiresAt, sql`now()`));
const expired = () => new ApiFailure("expired", "This request has expired — start again");

/** Uses a challenge up. Inside the transaction that saves the result, it is used up only if that work succeeds. */
export async function consumeChallenge(challenge: string, purpose: Purpose, executor: Pick<typeof db, "update"> = db): Promise<void> {
  const used = await executor.update(webauthnChallenges).set({ usedAt: sql`now()` }).where(usable(challenge, purpose)).returning({ id: webauthnChallenges.id });
  if (!used.length) throw expired();
}

const clientDataSchema = z.object({ challenge: z.string() });
/** The challenge a WebAuthn response answers. */
export function challengeOf(response: { clientDataJSON: string }): string {
  const malformed = new ApiFailure("invalid_request", "Malformed passkey response");
  let clientData: unknown;
  try {
    clientData = JSON.parse(Buffer.from(response.clientDataJSON, "base64url").toString());
  } catch {
    throw malformed;
  }
  const parsed = clientDataSchema.safeParse(clientData);
  if (!parsed.success) throw malformed;
  return parsed.data.challenge;
}

export async function registrationOptions(purpose: "register" | "add_device", displayName: string, userId?: string): Promise<PublicKeyCredentialCreationOptionsJSON> {
  // `extensions` is dropped: we request none, and the library types it differently from the browser's JSON form.
  const { extensions: _none, ...options } = await generateRegistrationOptions({
    rpName: "Lune",
    rpID: relyingParty().id,
    userName: displayName,
    userDisplayName: displayName,
    attestationType: "none",
    supportedAlgorithmIDs: [ES256],
    authenticatorSelection: { residentKey: "required", userVerification: "required" },
  });
  await issueChallenge(options.challenge, purpose, userId);
  return options;
}

export type NewPasskey = Required<Pick<typeof passkeys.$inferInsert, "credentialId" | "publicKeyCose" | "publicKeyP256" | "signCount" | "transports" | "backedUp">>;

/**
 * Verifies a new passkey against the challenge we issued and extracts its key. The challenge stays usable: the caller
 * consumes it in the transaction that saves the passkey, so an attempt that fails on the way can be repeated with the
 * same passkey instead of leaving a dead one on the phone.
 */
export async function verifyRegistration(registration: PasskeyRegistration, purpose: "register" | "add_device"): Promise<NewPasskey> {
  const { clientDataJSON, attestationObject, transports = [] } = registration.response;
  const challenge = challengeOf(registration.response);
  const [issued] = await db.select({ id: webauthnChallenges.id }).from(webauthnChallenges).where(usable(challenge, purpose));
  if (!issued) throw expired();
  const { id, origin } = relyingParty();
  const result = await verifyRegistrationResponse({
    response: { id: registration.id, rawId: registration.rawId, type: registration.type, response: { clientDataJSON, attestationObject }, clientExtensionResults: {} } satisfies RegistrationResponseJSON,
    expectedChallenge: challenge,
    expectedOrigin: origin,
    expectedRPID: id,
    requireUserVerification: true,
    supportedAlgorithmIDs: [ES256],
  }).catch(() => null);
  if (!result?.verified || !result.registrationInfo) throw new ApiFailure("invalid_request", "The passkey could not be verified");

  const { credential, credentialBackedUp } = result.registrationInfo;
  const point = Buffer.from(convertCOSEtoPKCS(credential.publicKey)); // 0x04 ‖ x ‖ y
  const yIsOdd = ((point[64] ?? 0) & 1) === 1;
  return {
    credentialId: credential.id,
    publicKeyCose: Buffer.from(credential.publicKey),
    publicKeyP256: Buffer.concat([Buffer.from([yIsOdd ? 3 : 2]), point.subarray(1, 33)]), // compressed: what Swig stores
    signCount: credential.counter,
    transports,
    backedUp: credentialBackedUp,
  };
}

/** Sign-in with any passkey of this site (discoverable credential). */
export async function loginOptions(): Promise<PublicKeyCredentialRequestOptionsJSON> {
  const { extensions: _none, ...options } = await generateAuthenticationOptions({ rpID: relyingParty().id, userVerification: "required" });
  await issueChallenge(options.challenge, "login");
  return options;
}

/** Options for signing one known challenge with one known passkey (approvals). */
export const requestOptions = (challenge: string, credentialId: string): PublicKeyCredentialRequestOptionsJSON => ({
  challenge,
  rpId: relyingParty().id,
  allowCredentials: [{ id: credentialId, type: "public-key" }],
  userVerification: "required",
  timeout: 60_000,
});

export async function passkeyByCredential(credentialId: string): Promise<PasskeyRow | undefined> {
  const [row] = await db.select().from(passkeys).where(and(eq(passkeys.credentialId, credentialId), isNull(passkeys.revokedAt)));
  return row;
}

/** Checks an assertion that is not a transaction: this passkey, this challenge, this site, user verified. */
export async function verifyAssertion(assertion: PasskeyAssertion, passkey: PasskeyRow, expectedChallenge: string): Promise<void> {
  const { id, origin } = relyingParty();
  const { clientDataJSON, authenticatorData, signature } = assertion.response;
  const result = await verifyAuthenticationResponse({
    response: { id: assertion.id, rawId: assertion.rawId, type: assertion.type, response: { clientDataJSON, authenticatorData, signature }, clientExtensionResults: {} } satisfies AuthenticationResponseJSON,
    expectedChallenge,
    expectedOrigin: origin,
    expectedRPID: id,
    requireUserVerification: true,
    credential: { id: passkey.credentialId, publicKey: new Uint8Array(passkey.publicKeyCose), counter: passkey.signCount },
  }).catch(() => null);
  if (!result?.verified) throw new ApiFailure("unauthorized", "The passkey signature does not match");
  await db.update(passkeys).set({ signCount: result.authenticationInfo.newCounter, lastUsedAt: sql`now()` }).where(eq(passkeys.id, passkey.id));
}
