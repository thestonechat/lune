/**
 * Passkeys on this device: their failures in plain words, and the device's label. Owner signing itself is
 * prepare → Face ID → submit in `useDecideApproval` (hooks/use-approvals.ts).
 *
 * iOS Safari rule for every Face ID tap: call `createPasskey` / `assertPasskey` / `signWithPasskey` synchronously in the
 * tap handler, with options fetched before the tap. Any awaited request first ends the tap's user activation and
 * WebAuthn fails with NotAllowedError. Mutations therefore take the already-started promise as their variables.
 */
import { browserSupportsWebAuthn, WebAuthnError } from "@simplewebauthn/browser";
import { dataSource } from "./source";

/** cancelled = the user closed Face ID (retry) · unsupported = no WebAuthn here (insecure context) · failed = anything else. */
export type PasskeyFailure = { kind: "cancelled" | "unsupported" | "failed"; message: string };

export function describePasskeyError(error: unknown): PasskeyFailure {
  if (dataSource() === "real" && !browserSupportsWebAuthn()) return { kind: "unsupported", message: "Passkeys need https or localhost." };
  if (error instanceof WebAuthnError) {
    if (error.code === "ERROR_INVALID_DOMAIN") return { kind: "unsupported", message: "Passkeys need https or localhost." };
    if (error.code === "ERROR_INVALID_RP_ID") return { kind: "failed", message: "Open Lune from its own address to use your passkey." };
    if (error.code === "ERROR_AUTHENTICATOR_PREVIOUSLY_REGISTERED") return { kind: "failed", message: "This device already has a passkey for this wallet." };
  }
  // WebAuthnError keeps the DOMException's name: NotAllowedError = dismissed or timed out, AbortError = aborted.
  if (error instanceof Error && (error.name === "NotAllowedError" || error.name === "AbortError")) return { kind: "cancelled", message: "Face ID was cancelled." };
  return { kind: "failed", message: error instanceof Error ? error.message : "Something went wrong. Try again." };
}

/** What this device calls itself, shown to owners: "iPhone", "iPad", or "<browser> on <system>" ("Chrome on Mac"). */
export function deviceLabel(): string {
  const ua = typeof navigator === "undefined" ? "" : navigator.userAgent;
  if (/iPhone/.test(ua)) return "iPhone";
  // iPadOS reports itself as a Mac; touch gives it away.
  if (/iPad/.test(ua) || (/Macintosh/.test(ua) && navigator.maxTouchPoints > 1)) return "iPad";
  const browser = /Edg\//.test(ua) ? "Edge" : /Firefox\//.test(ua) ? "Firefox" : /Chrome\//.test(ua) ? "Chrome" : /Safari\//.test(ua) ? "Safari" : "Browser";
  const system = /Macintosh/.test(ua) ? "Mac" : /Windows/.test(ua) ? "Windows" : /Android/.test(ua) ? "Android" : /Linux/.test(ua) ? "Linux" : null;
  return system ? `${browser} on ${system}` : browser;
}
