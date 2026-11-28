/** Background side of the API session: logs in with the device key (challenge → vault signs → bearer token). */
import type { DeviceLoginRequest, SessionToken } from '@lune/core/contracts';
import { asSolanaAddress } from '@lune/core/types';
import { base64 } from '@scure/base';
import { readToken, writeToken, type Auth } from '@/lib/api/auth';
import { deviceAuth } from '@/lib/api/http';
import * as vault from '@/lib/vault/vault';
import { joinPending } from './join';

/** The server's login prefix: a login signature can never double as a transaction or confirmation signature. */
const LOGIN_PREFIX = 'lune:login:';

let pending: Promise<string | null> | null = null;

/** Proves this browser holds its device key: a fresh server challenge, signed (signing in, or asking to join a wallet). */
export async function proveDeviceKey(): Promise<DeviceLoginRequest> {
  const key = await vault.getPublicKey();
  if (!key) throw new Error('No device key in this browser');
  const publicKey = asSolanaAddress(key);
  const { challenge } = await deviceAuth.challenge(publicKey);
  if (!challenge.startsWith(LOGIN_PREFIX)) throw new Error('Unexpected login challenge — refusing to sign');
  const signature = await vault.signMessage(new TextEncoder().encode(challenge));
  return { publicKey, challenge, signature: base64.encode(signature) };
}

async function login(): Promise<string | null> {
  // While joining, this key has no wallet yet: the session comes with the owner's approval (join.ts), not a login.
  if (!(await vault.getPublicKey()) || !(await vault.isUnlocked()) || (await joinPending())) return null;
  const session = await deviceAuth.login(await proveDeviceKey());
  await writeToken(session?.token ?? null);
  return session?.token ?? null;
}

/** A fresh session token, or null when Lune is locked or this key has no wallet. Concurrent callers share one login. */
export function refreshSession(): Promise<string | null> {
  pending ??= login().finally(() => {
    pending = null;
  });
  return pending;
}

/**
 * While a new key is being set up (onboarding, a join request), sign-ins wait for it instead of logging in with a key
 * that has no wallet yet, and get the session it opens, if any.
 */
export function settingUp<T>(task: Promise<T>, sessionOf: (result: T) => SessionToken | null): Promise<T> {
  pending = task
    .then(async (result) => {
      const token = sessionOf(result)?.token ?? null;
      if (token) await writeToken(token);
      return token;
    }, () => null)
    .finally(() => {
      pending = null;
    });
  return task;
}

export const backgroundAuth: Auth = { token: readToken, refresh: refreshSession };
