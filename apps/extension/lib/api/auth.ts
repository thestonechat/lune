/**
 * The bearer session for `${APP_URL}/api`. The token lives in storage.session (extension pages + background only —
 * content scripts can't read it and never call the API). Only the background can log in (the vault signs the
 * challenge), so pages ask it to over messaging; the background installs its own `Auth` with `setAuth`.
 */
import { browser } from 'wxt/browser';
import { send } from '@/lib/messaging';

export const SESSION_TOKEN_KEY = 'lune:session-token';

export interface Auth {
  /** The current token, if any. */
  token(): Promise<string | null>;
  /** A fresh token after a 401 (re-login with the device key), or null when that isn't possible (locked, no wallet). Rejects when signing in failed. */
  refresh(): Promise<string | null>;
}

export async function readToken(): Promise<string | null> {
  const value: unknown = (await browser.storage.session.get(SESSION_TOKEN_KEY))[SESSION_TOKEN_KEY];
  return typeof value === 'string' ? value : null;
}

export async function writeToken(token: string | null): Promise<void> {
  if (token) await browser.storage.session.set({ [SESSION_TOKEN_KEY]: token });
  else await browser.storage.session.remove(SESSION_TOKEN_KEY);
}

let auth: Auth = {
  token: readToken,
  // A failed sign-in (offline, server down) rejects: only a real null means "locked or no wallet", which shows onboarding.
  refresh: () => send({ type: 'session.refresh' }),
};

export const getAuth = (): Auth => auth;

/** Background only, once at startup. */
export function setAuth(next: Auth): void {
  auth = next;
}

/** `Authorization` header for the current session, signing in first if needed (empty when that isn't possible). */
export async function authHeaders(): Promise<Record<string, string>> {
  const token = (await auth.token()) ?? (await auth.refresh());
  return token ? { Authorization: `Bearer ${token}` } : {};
}
