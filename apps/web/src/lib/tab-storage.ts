/**
 * JSON values in this tab's sessionStorage: they survive a reload, not a new tab. Used for the secret tokens a new
 * device polls with (pairing claim, join request), so a reload keeps waiting. Writers notify `useTabValue` readers.
 */
import type { JoinCreated } from "@lune/core/contracts";

/** The new device's pending "I already have Lune" request (hooks/use-join.ts). */
export const JOIN_TAB_KEY = "lune.join";

/**
 * What the new device keeps under JOIN_TAB_KEY while it waits. `joinToken` is its secret; `passkey` identifies the new
 * passkey, renamed after the wallet once that's known.
 */
export type StoredJoin = Pick<JoinCreated, "code" | "url" | "joinToken" | "expiresAt"> & {
  credentialId: string;
  passkey: { rpId: string; userId: string };
};

const listeners = new Set<() => void>();

export const subscribeTab = (listener: () => void) => (listeners.add(listener), () => void listeners.delete(listener));

export function readTab(key: string): string | null {
  try {
    return window.sessionStorage.getItem(key);
  } catch {
    return null;
  }
}

export function writeTab<T>(key: string, value: T | null) {
  try {
    if (value === null) window.sessionStorage.removeItem(key);
    else window.sessionStorage.setItem(key, JSON.stringify(value));
  } catch {
    // storage unavailable — this tab simply forgets it on reload
  }
  for (const listener of listeners) listener();
}
