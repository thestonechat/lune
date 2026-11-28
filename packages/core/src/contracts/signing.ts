/**
 * Owner signing. Owner keys never leave the device, so everything an owner decides is two calls:
 *   prepare → server returns `OwnerSignRequest` (what to sign)
 *   submit  → client returns `OwnerSignature`; server verifies it and carries the decision out
 * What the signature does depends on the approval:
 *   transaction  — it moves funds or changes the smart account (payment, swap, allowance, signers). The server builds
 *                  the transaction and the owner's signature authorizes it on-chain.
 *   confirmation — it changes Lune's own data (saving or removing a contact). Nothing is sent to the chain; the
 *                  signature proves that an owner asked for it — the server and the AI hold no owner key.
 * Two owner key types:
 *   device  — ed25519 key in the extension vault. Signs `message`: a serialized Solana transaction message, or for a
 *             confirmation the UTF-8 bytes of `ownerConfirmationMessage(approval.id)`.
 *   passkey — secp256r1 WebAuthn credential (phone PWA / browser). Signs the challenge in `options`: derived from the
 *             transaction, or for a confirmation the SHA-256 of that same text.
 * The client does the same in every case. Requests are short-lived: sign and submit right away.
 */
import { z } from "zod";
import { idSchema, solanaAddressSchema, timestampSchema } from "./common";

// WebAuthn payloads use the JSON shapes of `@simplewebauthn/browser` (`startRegistration` / `startAuthentication`),
// which are also what `PublicKeyCredential.toJSON()` returns. All binary fields are base64url.

export const passkeyRegistrationSchema = z.looseObject({
  id: z.base64url(),
  rawId: z.base64url(),
  type: z.literal("public-key"),
  response: z.looseObject({
    clientDataJSON: z.base64url(),
    attestationObject: z.base64url(),
    transports: z.array(z.string()).optional(),
  }),
});
export type PasskeyRegistration = z.infer<typeof passkeyRegistrationSchema>;

export const passkeyAssertionSchema = z.looseObject({
  id: z.base64url(),
  rawId: z.base64url(),
  type: z.literal("public-key"),
  response: z.looseObject({
    clientDataJSON: z.base64url(),
    authenticatorData: z.base64url(),
    signature: z.base64url(),
    userHandle: z.base64url().optional(),
  }),
});
export type PasskeyAssertion = z.infer<typeof passkeyAssertionSchema>;

const isObject = (value: unknown) => typeof value === "object" && value !== null;
/** Pass to `startRegistration({ optionsJSON })`. Always ES256 (secp256r1), resident key, user verification required. */
export const passkeyCreationOptionsSchema = z.custom<PublicKeyCredentialCreationOptionsJSON>(isObject);
/** Pass to `startAuthentication({ optionsJSON })`. */
export const passkeyRequestOptionsSchema = z.custom<PublicKeyCredentialRequestOptionsJSON>(isObject);

/**
 * What an owner signs to confirm an approval that sends no transaction. The prefix keeps it from ever being valid as
 * a transaction or as a `lune:login:` challenge; a client can rebuild it from the approval it shows before signing.
 */
export const ownerConfirmationMessage = (approvalId: string) => `lune:confirm:${approvalId}`;

/** Which owner key the client will sign with. */
export const ownerSignerSchema = z.discriminatedUnion("type", [
  z.object({ type: z.literal("device"), publicKey: solanaAddressSchema }),
  z.object({ type: z.literal("passkey"), credentialId: z.base64url() }),
]);
export type OwnerSigner = z.infer<typeof ownerSignerSchema>;

export const ownerSignRequestSchema = z.discriminatedUnion("type", [
  /** `signature = vault.signMessage(base64Decode(message))` — a serialized Solana transaction message, or a confirmation text. */
  z.object({ type: z.literal("device"), id: idSchema, message: z.base64(), expiresAt: timestampSchema }),
  /** `assertion = startAuthentication({ optionsJSON: options })` */
  z.object({ type: z.literal("passkey"), id: idSchema, options: passkeyRequestOptionsSchema, expiresAt: timestampSchema }),
]);
export type OwnerSignRequest = z.infer<typeof ownerSignRequestSchema>;

export const ownerSignatureSchema = z.discriminatedUnion("type", [
  /** 64-byte ed25519 signature, base64. */
  z.object({ type: z.literal("device"), id: idSchema, signature: z.base64() }),
  z.object({ type: z.literal("passkey"), id: idSchema, assertion: passkeyAssertionSchema }),
]);
export type OwnerSignature = z.infer<typeof ownerSignatureSchema>;
