/**
 * Owner keys on this device: WebAuthn passkeys (Face ID / Touch ID) via @simplewebauthn/browser.
 * Real passkeys need a secure context (https or localhost) and the RP id the server issued the options for.
 * In mock mode (lib/source.ts) nothing touches WebAuthn: a Face-ID-length pause returns placeholder payloads.
 */
import type { OwnerSignature, OwnerSigner, OwnerSignRequest, PasskeyAssertion, PasskeyRegistration } from "@lune/core/contracts";
import { startAuthentication, startRegistration } from "@simplewebauthn/browser";
import type { PasskeyCreationOptions, PasskeyRequestOptions } from "./api/client";
import { passkeySigner } from "./session";
import { dataSource } from "./source";

// The contracts type options with the DOM lib's JSON types (string enums widened to string); the server builds them
// with SimpleWebAuthn, so they are SimpleWebAuthn's own shapes.
type RegistrationOptions = Parameters<typeof startRegistration>[0]["optionsJSON"];
type AuthenticationOptions = Parameters<typeof startAuthentication>[0]["optionsJSON"];

const pause = (ms: number) => new Promise((r) => setTimeout(r, ms));
const b64url = (s: string) => btoa(s).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
const MOCK_CREDENTIAL = b64url("pk_mock_iphone");

export class PasskeyError extends Error {
  name = "PasskeyError";
}

/** Face ID → a new passkey for the options the server issued (onboarding or pairing). */
export async function createPasskey(options: PasskeyCreationOptions): Promise<PasskeyRegistration> {
  if (dataSource() === "mock") {
    await pause(1400);
    return { id: MOCK_CREDENTIAL, rawId: MOCK_CREDENTIAL, type: "public-key", response: { clientDataJSON: b64url("{}"), attestationObject: b64url("mock") } };
  }
  const { response, ...credential } = await startRegistration({ optionsJSON: options as RegistrationOptions });
  return { ...credential, response: { ...response } };
}

/** Face ID → an assertion over the server's challenge (login, or an owner approval). */
export async function assertPasskey(options: PasskeyRequestOptions): Promise<PasskeyAssertion> {
  if (dataSource() === "mock") {
    await pause(1100);
    return { id: MOCK_CREDENTIAL, rawId: MOCK_CREDENTIAL, type: "public-key", response: { clientDataJSON: b64url("{}"), authenticatorData: b64url("mock"), signature: b64url("mock") } };
  }
  const { response, ...credential } = await startAuthentication({ optionsJSON: options as AuthenticationOptions });
  return { ...credential, response: { ...response } };
}

/** Signs whatever `prepare` returned. The phone only holds passkeys, so a device-key request is a wiring error. */
export async function signWithPasskey(request: OwnerSignRequest): Promise<OwnerSignature> {
  if (request.type !== "passkey") throw new PasskeyError("This approval needs the browser extension's key.");
  return { type: "passkey", id: request.id, assertion: await assertPasskey(request.options) };
}

type CurrentUserDetails = { rpId: string; userId: string; name: string; displayName: string };

/**
 * Best effort: tells the password manager a passkey's account name (a joining device makes its passkey before it knows
 * the wallet's). Feature-detected and fire-and-forget: it never throws, blocks or reports.
 */
export function renamePasskey(passkey: { rpId: string; userId: string }, name: string) {
  if (dataSource() === "mock" || typeof PublicKeyCredential === "undefined") return;
  const signal = (PublicKeyCredential as unknown as { signalCurrentUserDetails?: (details: CurrentUserDetails) => Promise<void> }).signalCurrentUserDetails;
  if (typeof signal !== "function") return;
  try {
    signal.call(PublicKeyCredential, { ...passkey, name, displayName: name }).catch(() => {});
  } catch {
    // unsupported shape in this browser: keep the old name
  }
}

/** The passkey this device signs owner actions with. */
export function currentPasskeySigner(): OwnerSigner {
  if (dataSource() === "mock") return { type: "passkey", credentialId: MOCK_CREDENTIAL };
  const signer = passkeySigner();
  if (!signer) throw new PasskeyError("This device has no Lune passkey. Sign in with Face ID first.");
  return signer;
}
