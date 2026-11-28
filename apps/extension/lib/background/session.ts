/** Background side of the API session: logs in with the device key (challenge → vault signs → bearer token). */
import type { DeviceLoginRequest } from '@lune/core/contracts';
import { asSolanaAddress } from '@lune/core/types';
import { base64 } from '@scure/base';
import { readToken, writeToken, type Auth } from '@/lib/api/auth';
import { deviceAuth } from '@/lib/api/http';
import * as vault from '@/lib/vault/vault';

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
  if (!(await vault.getPublicKey()) || !(await vault.isUnlocked())) return null;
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

export const backgroundAuth: Auth = { token: readToken, refresh: refreshSession };
