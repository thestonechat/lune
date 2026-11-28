/**
 * This device's Lune login: the bearer session token and the passkey credential it signs owner actions with.
 * Both live in localStorage (the PWA has no cookies on the API). The token only grants AI-allowance power;
 * anything an owner decides still needs the passkey.
 */
import type { OwnerSigner, SessionToken } from "@lune/core/contracts";

const TOKEN_KEY = "lune.session";
const SESSION_ID_KEY = "lune.session.id";
const CREDENTIAL_KEY = "lune.passkey";

function read(key: string): string | null {
  try {
    return window.localStorage.getItem(key);
  } catch {
    return null;
  }
}

function write(key: string, value: string | null) {
  try {
    if (value === null) window.localStorage.removeItem(key);
    else window.localStorage.setItem(key, value);
  } catch {
    // storage unavailable — the session lasts for this page only
  }
}

export const sessionToken = () => read(TOKEN_KEY);
export const sessionId = () => read(SESSION_ID_KEY);

export function saveSession({ token, session }: SessionToken) {
  write(TOKEN_KEY, token);
  write(SESSION_ID_KEY, session.id);
}

export function clearSession() {
  write(TOKEN_KEY, null);
  write(SESSION_ID_KEY, null);
}

/** `Authorization` header for the API client and the agent transport; empty when signed out. */
export function authHeaders(): Record<string, string> {
  const token = sessionToken();
  return token ? { Authorization: `Bearer ${token}` } : {};
}

/** Remember the passkey created (registration) or used (login) on this device. */
export const savePasskeyCredential = (credentialId: string) => write(CREDENTIAL_KEY, credentialId);

/** The owner key this device signs with, or null when it has none (e.g. signed in elsewhere). */
export function passkeySigner(): OwnerSigner | null {
  const credentialId = read(CREDENTIAL_KEY);
  return credentialId ? { type: "passkey", credentialId } : null;
}
