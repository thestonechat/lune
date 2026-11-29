/**
 * A second owner device. Keys never leave a device: the new one makes its own key, an existing owner signs that key
 * onto the smart account (an `add_signer` approval), and the new device then receives its session. Two ways to start:
 *
 * A. "Add a device": started on a device that already owns the wallet, which shows a QR code.
 *   1. Owner device          POST /api/pairing                      → PairingCreated      show `url` as a QR code
 *   2. New phone opens url   GET  /api/pairing/claim?code=          → PairingClaimOptions  create a passkey with `options`
 *                                                                      (error `expired` = code used up, timed out or unknown)
 *                            POST /api/pairing/claim  PairingClaimRequest → PairingClaimed (keep `claimToken`)
 *   3. Owner device polls    GET  /api/pairing/:id                  → Pairing             status "claimed" → show device, then
 *                            run `approvalId` through the normal approval prepare/submit (an owner-signed `add_signer`)
 *   4. New phone polls       GET  /api/pairing/claim/status?claimToken= → PairingClaimStatus  "completed" carries its session
 *
 * B. "I already have Lune": started on the NEW device (extension, phone or browser), which shows a short code.
 *   1. New device makes its own key:
 *        extension           POST /api/auth/device/challenge        → sign the challenge with the device key
 *        phone / browser     POST /api/join/passkey-options  JoinPasskeyOptionsRequest → JoinPasskeyOptions → create a passkey
 *                            POST /api/join  JoinRequest            → JoinCreated   show `code` and `url` (QR), keep `joinToken`
 *   2. Owner device          GET  /api/join/:code                   → Join          who is asking, and since when
 *                            POST /api/join/:code/accept  JoinAcceptRequest → JoinAccepted  the approval to sign; with `signer`
 *                                                                      also its sign request, so one submit is all that is left
 *                            POST /api/join/:code/reject            → Join          (before or after accepting)
 *                            (error `expired` = code used up, timed out or unknown · `rate_limited` = too many tries)
 *   3. New device polls      GET  /api/join/status?joinToken=       → JoinStatus    `wallet` = who accepted · "completed" carries its session
 *      …or gives up          POST /api/join/cancel  JoinCancelRequest → JoinStatus  the request is closed, its approval too
 *
 * Either way a code works once and for a few minutes, and nothing changes on-chain without an owner's signature.
 */
import { z } from "zod";
import { approvalSchema } from "./approvals";
import { idSchema, lineSchema, solanaAddressSchema, timestampSchema } from "./common";
import { deviceLoginRequestSchema, passkeyOptionsRequestSchema, sessionTokenSchema } from "./sessions";
import { ownerSignerSchema, ownerSignRequestSchema, passkeyCreationOptionsSchema, passkeyRegistrationSchema } from "./signing";
import { signerKindSchema } from "./wallet";

/** pending = waiting for the other device · claimed = wallet and new key both known, waiting for an owner to sign · completed = on-chain. */
export const pairingStatusSchema = z.enum(["pending", "claimed", "completed", "rejected", "expired"]);
export type PairingStatus = z.infer<typeof pairingStatusSchema>;

export const pairingCreatedSchema = z.object({
  id: idSchema,
  /** `${APP_URL}/pair/<one-time code>` — encode this in the QR. */
  url: z.url(),
  expiresAt: timestampSchema,
});
export type PairingCreated = z.infer<typeof pairingCreatedSchema>;

export const pairingClaimOptionsSchema = z.object({
  /** Whose wallet the phone is joining, to show before Face ID. null when its owner gave no name: say "a Lune wallet". */
  displayName: z.string().nullable(),
  /** The device showing the QR code: the wallet's extension ("Arc extension"), or the phone a phone-first wallet was made on ("iPhone"). null only when that device has no label. */
  browser: z.string().nullable(),
  /** The code can be claimed until then. */
  expiresAt: timestampSchema,
  options: passkeyCreationOptionsSchema,
});
export type PairingClaimOptions = z.infer<typeof pairingClaimOptionsSchema>;

export const pairingClaimRequestSchema = z.object({
  code: z.string().min(1),
  /** "iPhone" — shown in the extension's confirmation. */
  label: lineSchema.max(64),
  registration: passkeyRegistrationSchema,
});
export type PairingClaimRequest = z.infer<typeof pairingClaimRequestSchema>;

export const pairingClaimedSchema = z.object({ claimToken: z.string().min(32), status: pairingStatusSchema });
export type PairingClaimed = z.infer<typeof pairingClaimedSchema>;

/** The extension's view. */
export const pairingSchema = z.object({
  id: idSchema,
  status: pairingStatusSchema,
  /** Set once claimed. `publicKey` = hex compressed secp256r1 key that will be added on-chain — show it. */
  device: z.object({ label: z.string(), publicKey: z.string() }).nullable(),
  /** `add_signer` approval to sign, once claimed. */
  approvalId: idSchema.nullable(),
  expiresAt: timestampSchema,
});
export type Pairing = z.infer<typeof pairingSchema>;

/** The phone's view. `session` is returned once, when the status first reads "completed". */
export const pairingClaimStatusSchema = z.object({
  status: pairingStatusSchema,
  session: sessionTokenSchema.nullable(),
  /** With "rejected" in B: true when the new device took its request back itself (`POST /api/join/cancel`), not an owner who said no. */
  cancelled: z.boolean().optional(),
  /**
   * The wallet the device is being added to, known from "claimed" on. In B whoever sees the code can accept it, so
   * show the name on the new device ("Joining Nika's wallet") and let the user stop if that is not their wallet.
   * `displayName` is null when its owner gave no name: say "a Lune wallet" and show the address.
   */
  wallet: z.object({ displayName: z.string().nullable(), vaultAddress: solanaAddressSchema }).optional(),
});
export type PairingClaimStatus = z.infer<typeof pairingClaimStatusSchema>;

// ── B. "I already have Lune": the new device asks, an owner lets it in ───────

/** The characters of a join code: digits and capitals, without the look-alikes I, L, O and U. */
export const JOIN_CODE_ALPHABET = "0123456789ABCDEFGHJKMNPQRSTVWXYZ";

/**
 * An 8-character join code. Parses what a person types: case, spaces and dashes do not matter, and the letters
 * O, I and L are read as the digits they look like.
 */
export const joinCodeSchema = z
  .string()
  .transform((typed) => typed.toUpperCase().replace(/[\s-]/g, "").replace(/O/g, "0").replace(/[IL]/g, "1"))
  .pipe(z.string().regex(new RegExp(`^[${JOIN_CODE_ALPHABET}]{8}$`), "A code is 8 letters and digits"));

/** "K7QM2XD4" → "K7QM-2XD4": how to show a code. */
export const formatJoinCode = (code: string) => `${code.slice(0, 4)}-${code.slice(4)}`;

/** POST /api/join/passkey-options: for `startRegistration`, before the tap that creates the passkey. */
/**
 * The name the new passkey is saved under. The new device does not know the wallet's name yet, so it can leave the
 * name out. Once it has joined, a browser with the WebAuthn Signal API can put the real one there:
 * `PublicKeyCredential.signalCurrentUserDetails({ rpId, userId: options.user.id, name, displayName })`.
 */
export const joinPasskeyOptionsRequestSchema = z.object({ displayName: passkeyOptionsRequestSchema.shape.displayName.default("Lune wallet") });
export type JoinPasskeyOptionsRequest = z.input<typeof joinPasskeyOptionsRequestSchema>;

export const joinPasskeyOptionsSchema = z.object({ options: passkeyCreationOptionsSchema });
export type JoinPasskeyOptions = z.infer<typeof joinPasskeyOptionsSchema>;

export const joinRequestSchema = z.object({
  /** The new device's own key. */
  owner: z.discriminatedUnion("type", [
    /** Extension: the device key and its signature over a fresh `/api/auth/device/challenge`, exactly as for signing in. */
    deviceLoginRequestSchema.extend({ type: z.literal("device") }),
    /** Phone / browser: a passkey created with the options from `/api/join/passkey-options`. */
    z.object({ type: z.literal("passkey"), registration: passkeyRegistrationSchema }),
  ]),
  /**
   * What the device calls itself, shown to the owner who decides: "Chrome on MacBook", "iPhone". One line of plain
   * text: it is quoted in the request the owner reads, so it may carry no control or invisible formatting characters.
   */
  label: z
    .string()
    .trim()
    .min(1)
    .max(64)
    .regex(/^[^\p{Cc}\p{Cf}]+$/u, "A device name is one line of plain text"),
});
export type JoinRequest = z.infer<typeof joinRequestSchema>;

export const joinCreatedSchema = z.object({
  /** Show it with `formatJoinCode`: the owner types it on a device that already has the wallet. */
  code: joinCodeSchema,
  /** `${APP_URL}/link/<code>`: the same code as a QR, for a phone that has the wallet. */
  url: z.url(),
  /** Secret, for this device only: poll `/api/join/status` with it. */
  joinToken: z.string().min(32),
  /** The key that will be added (base58 device key, or hex compressed passkey key). The owner's device shows the same one. */
  publicKey: z.string(),
  /** An owner can accept the code until then. */
  expiresAt: timestampSchema,
});
export type JoinCreated = z.infer<typeof joinCreatedSchema>;

/**
 * The owner device's view of a join request. Anyone can ask to join, and whoever is let in controls the wallet, so
 * say it before the owner accepts: approve only a request you started yourself, just now, on your own device.
 * `device.label` is whatever that device typed; `device.publicKey` and `createdAt` are facts to check it against.
 */
export const joinSchema = z.object({
  id: idSchema,
  /** pending = not accepted yet · claimed = accepted: `approvalId` waits for an owner's signature. */
  status: pairingStatusSchema,
  /**
   * With "rejected": true when the new device took its request back itself ("The device withdrew its request"), not
   * an owner who said no. The approval it had opened is rejected with the same words as its `error`.
   */
  cancelled: z.boolean().optional(),
  device: z.object({
    label: z.string(),
    /** owner_device = a browser extension's key · owner_passkey = the passkey of a phone or browser. */
    kind: signerKindSchema.extract(["owner_device", "owner_passkey"]),
    publicKey: z.string(),
  }),
  /** When the new device asked. */
  createdAt: timestampSchema,
  /** Until when it can be accepted; once accepted, until when the approval can be signed. */
  expiresAt: timestampSchema,
  /** The `add_signer` approval to sign (or reject), once accepted. */
  approvalId: idSchema.nullable(),
});
export type Join = z.infer<typeof joinSchema>;

export const joinAcceptRequestSchema = z.object({
  /** The key this device will sign with, as for `/api/approvals/:id/prepare`: the answer then carries the sign request. */
  signer: ownerSignerSchema.optional(),
});
export type JoinAcceptRequest = z.infer<typeof joinAcceptRequestSchema>;

/** An accepted join request, with what its owner needs to sign it without asking again. */
export const joinAcceptedSchema = joinSchema.extend({
  /** The `add_signer` approval, as `GET /api/approvals/:id` returns it. */
  approval: approvalSchema,
  /** With `signer`, while the approval can still be signed: what `POST /api/approvals/:id/prepare` returns. */
  sign: ownerSignRequestSchema.optional(),
});
export type JoinAccepted = z.infer<typeof joinAcceptedSchema>;

/**
 * The new device takes its request back ("Cancel", "Not my wallet"): nobody can accept the code any more, and the
 * approval that accepting opened is rejected, so it leaves the owners' lists. Answers with how the request stands
 * now ("rejected", `cancelled`); `conflict` when an owner has already signed (the device is on that wallet).
 */
export const joinCancelRequestSchema = joinCreatedSchema.pick({ joinToken: true });
export type JoinCancelRequest = z.infer<typeof joinCancelRequestSchema>;

/**
 * The new device's view, as the phone's in A: `wallet` says whose wallet accepted the code, and `session` is returned
 * once, when the status first reads "completed".
 */
export const joinStatusSchema = pairingClaimStatusSchema;
export type JoinStatus = PairingClaimStatus;
