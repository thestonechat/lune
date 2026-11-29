/**
 * Accounts, onboarding and bearer sessions. Authenticated requests send `Authorization: Bearer <token>`.
 *
 *   POST   /api/onboarding/passkey-options  { displayName } → PasskeyOptionsResponse   (public; passkey only)
 *   POST   /api/onboarding                  OnboardingRequest → OnboardingResponse     (public; `rate_limited` = too many new wallets from here, or for today)
 *   POST   /api/auth/device/challenge       DeviceChallengeRequest → DeviceChallenge
 *   POST   /api/auth/device                 DeviceLoginRequest → SessionToken (extension)
 *   POST   /api/auth/passkey/options        → { options: PasskeyRequestOptions }
 *   POST   /api/auth/passkey                { assertion: PasskeyAssertion } → SessionToken (web)
 *   GET    /api/me                          → Me
 *   GET    /api/sessions                    → Session[]
 *   POST   /api/sessions                    CreateSessionRequest → SessionToken   (the Siri key)
 *   DELETE /api/sessions/:id
 *
 * The apps send `timezoneHeader()` with every request. Whenever a session opens (onboarding, signing in, a device
 * joining) the server keeps that zone as the user's clock: daily rules and the agent's sense of time run on it.
 */
import { z } from "zod";
import { approvalSchema } from "./approvals";
import { idSchema, lineSchema, positiveBaseUnitsSchema, solanaAddressSchema, timestampSchema, tokenSchema } from "./common";
import { passkeyAssertionSchema, passkeyCreationOptionsSchema, passkeyRegistrationSchema } from "./signing";
import { walletSchema, walletSignerSchema } from "./wallet";

/** Request header with the IANA zone of the device's clock: "Asia/Tbilisi". Anything the server does not know as a zone is ignored. */
export const TIMEZONE_HEADER = "x-lune-timezone";
export const timezoneHeader = (): Record<string, string> => ({ [TIMEZONE_HEADER]: Intl.DateTimeFormat().resolvedOptions().timeZone });

/** Mirrors the `session_kind` enum. web = PWA/browser · siri = Shortcut key (agent endpoint only) · extension. */
export const sessionKindSchema = z.enum(["web", "siri", "extension"]);
export type SessionKind = z.infer<typeof sessionKindSchema>;

export const sessionSchema = z.object({
  id: idSchema,
  kind: sessionKindSchema,
  label: z.string().nullable(),
  createdAt: timestampSchema,
  lastUsedAt: timestampSchema.nullable(),
  /** null = until revoked. */
  expiresAt: timestampSchema.nullable(),
});
export type Session = z.infer<typeof sessionSchema>;

/** The raw token exists only in this response (the server stores its hash). A token only ever grants AI-allowance power. */
export const sessionTokenSchema = z.object({ token: z.string().min(32), session: sessionSchema });
export type SessionToken = z.infer<typeof sessionTokenSchema>;

export const createSessionRequestSchema = z.object({ kind: z.literal("siri"), label: lineSchema.max(64).optional() });
export type CreateSessionRequest = z.infer<typeof createSessionRequestSchema>;

export const userSchema = z.object({ id: idSchema, displayName: z.string(), locale: z.enum(["en", "ka"]) });
export type User = z.infer<typeof userSchema>;

export const meSchema = z.object({ user: userSchema, wallet: walletSchema, signers: z.array(walletSignerSchema) });
export type Me = z.infer<typeof meSchema>;

// ── Device-key proof (extension): signing in, onboarding, asking to join ─────

export const deviceChallengeRequestSchema = z.object({ publicKey: solanaAddressSchema });
export type DeviceChallengeRequest = z.infer<typeof deviceChallengeRequestSchema>;

/**
 * Sign the UTF-8 bytes of `challenge` with the device key. The fixed prefix keeps a login signature from ever
 * being valid for a transaction; the vault must refuse to sign a login challenge without it.
 */
export const deviceChallengeSchema = z.object({ challenge: z.string().startsWith("lune:login:"), expiresAt: timestampSchema });
export type DeviceChallenge = z.infer<typeof deviceChallengeSchema>;

/** Proof that the sender holds a device key: a fresh challenge from `/api/auth/device/challenge`, signed. Good for one use. */
export const deviceLoginRequestSchema = z.object({
  publicKey: solanaAddressSchema,
  challenge: deviceChallengeSchema.shape.challenge,
  /** 64-byte ed25519 signature, base64. */
  signature: z.base64(),
});
export type DeviceLoginRequest = z.infer<typeof deviceLoginRequestSchema>;

// ── Onboarding: first owner key → smart account ─────────────────────────────

/**
 * What a wallet is called when its owner gives no name: how their own devices address them, not a name. To any other
 * device such a wallet has no name (`displayName: null`).
 */
export const UNNAMED_OWNER = "You";

export const onboardingRequestSchema = z.object({
  /** The owner's name; `UNNAMED_OWNER` when they gave none. */
  displayName: lineSchema.trim().min(1).max(64),
  /**
   * The first owner key, shown to be held by whoever asks (a wallet costs the bank an account and a grant):
   * the extension's device key with its signature over a fresh `/api/auth/device/challenge`, exactly as for signing
   * in, or a passkey created with the options endpoint.
   */
  owner: z.discriminatedUnion("type", [
    deviceLoginRequestSchema.extend({ type: z.literal("device") }),
    z.object({ type: z.literal("passkey"), registration: passkeyRegistrationSchema }),
  ]),
  /** Device label: "Arc extension", "iPhone". */
  label: lineSchema.max(64),
  /** The AI's first allowance per day, in base units of the wallet's main token. Omitted = 50 tokens. */
  periodLimit: positiveBaseUnitsSchema.optional(),
});
export type OnboardingRequest = z.infer<typeof onboardingRequestSchema>;

/** POST /api/onboarding/passkey-options: the name shown in the phone's passkey list. */
export const passkeyOptionsRequestSchema = onboardingRequestSchema.pick({ displayName: true });
export type PasskeyOptionsRequest = z.infer<typeof passkeyOptionsRequestSchema>;

/** `token` is the main token every new wallet starts with: `periodLimit` is in its base units (`token.decimals`). */
export const passkeyOptionsResponseSchema = z.object({ options: passkeyCreationOptionsSchema, token: tokenSchema });
export type PasskeyOptionsResponse = z.infer<typeof passkeyOptionsResponseSchema>;

/** The wallet exists on-chain after this call. Granting the AI its allowance is the first owner-signed action. */
export const onboardingResponseSchema = z.object({
  session: sessionTokenSchema,
  me: meSchema,
  /** `update_allowance` approval with the default allowance — run prepare/submit to switch the AI on. */
  approval: approvalSchema,
});
export type OnboardingResponse = z.infer<typeof onboardingResponseSchema>;

// ── Passkey login (phone) ───────────────────────────────────────────────────

/** POST /api/auth/passkey: the result of `startAuthentication` with the options from /api/auth/passkey/options. */
export const passkeyLoginRequestSchema = z.object({ assertion: passkeyAssertionSchema });
export type PasskeyLoginRequest = z.infer<typeof passkeyLoginRequestSchema>;
