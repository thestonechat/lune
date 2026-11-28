/**
 * Owner-key vault. BACKGROUND SERVICE WORKER ONLY — UI contexts talk to it through lib/messaging.ts.
 *
 * At rest:   encrypted record in chrome.storage.local (see crypto.ts for the scheme).
 * Unlocked:  decrypted PKCS#8 in chrome.storage.session (memory-only, cleared on browser restart, not readable by
 *            content scripts) so the wallet survives service-worker restarts; a non-extractable CryptoKey is cached
 *            in this module. Both are wiped on lock(), on auto-lock, and when the record disappears.
 * Auto-lock: unlocked state carries a deadline, extended by touch(); a chrome.alarms alarm enforces it.
 * Ordering:  every state read/write runs through one serial queue, so a late touch() can never revive a locked session
 *            and a signature can never complete after lock().
 */
import { base64 } from '@scure/base';
import { browser } from 'wxt/browser';
import { z } from 'zod';
import { getSettings } from '@/lib/settings';
import {
  createVaultRecord,
  decryptVaultRecord,
  importSigningKey,
  signEd25519,
  vaultRecordSchema,
  type VaultRecord,
} from './crypto';

const RECORD_KEY = 'lune:vault';
const SESSION_KEY = 'lune:vault-session';
export const AUTO_LOCK_ALARM = 'lune:auto-lock';
export const MIN_PASSWORD_LENGTH = 8;

const sessionSchema = z.object({ pkcs8: z.base64(), expiresAt: z.number() });
type Session = z.infer<typeof sessionSchema>;

export interface VaultStatus {
  exists: boolean;
  /** A record exists but can't be read (tampered / unknown format). Nothing can be signed. */
  corrupt: boolean;
  unlocked: boolean;
  publicKey: string | null;
  /** Epoch ms when auto-lock fires; null while locked. */
  expiresAt: number | null;
}

export class VaultLockedError extends Error {
  constructor() {
    super('Wallet is locked');
    this.name = 'VaultLockedError';
  }
}

let cachedKey: CryptoKey | null = null;
let onChange: () => void = () => {};

void browser.storage.session.setAccessLevel?.({ accessLevel: 'TRUSTED_CONTEXTS' });

/** Runs vault operations one at a time. Internal helpers below never call `serial` themselves (no re-entry). */
let queue: Promise<unknown> = Promise.resolve();
function serial<T>(task: () => Promise<T>): Promise<T> {
  const run = queue.then(task, task);
  queue = run.catch(() => {});
  return run;
}

interface RecordState {
  record: VaultRecord | null;
  /** Something is stored but fails validation. */
  corrupt: boolean;
}

async function readRecord(): Promise<RecordState> {
  const raw = (await browser.storage.local.get(RECORD_KEY))[RECORD_KEY];
  if (raw === undefined) return { record: null, corrupt: false };
  const parsed = vaultRecordSchema.safeParse(raw);
  return parsed.success ? { record: parsed.data, corrupt: false } : { record: null, corrupt: true };
}

async function requireRecord(): Promise<VaultRecord> {
  const state = await readRecord();
  if (state.record) return state.record;
  throw new Error(state.corrupt ? 'The wallet data in this browser is damaged' : 'No wallet in this browser');
}

async function lockNow(): Promise<void> {
  const wasUnlocked = cachedKey !== null || (await browser.storage.session.get(SESSION_KEY))[SESSION_KEY] !== undefined;
  cachedKey = null;
  await browser.storage.session.remove(SESSION_KEY);
  await browser.alarms.clear(AUTO_LOCK_ALARM);
  if (wasUnlocked) onChange();
}

/** The live session, or null. An expired session is locked on the spot. */
async function readSession(): Promise<Session | null> {
  const parsed = sessionSchema.safeParse((await browser.storage.session.get(SESSION_KEY))[SESSION_KEY]);
  if (!parsed.success) return null;
  if (parsed.data.expiresAt <= Date.now()) {
    await lockNow();
    return null;
  }
  return parsed.data;
}

async function deadline(): Promise<number> {
  const { autoLockMinutes } = await getSettings();
  return Date.now() + autoLockMinutes * 60_000;
}

async function startSession(pkcs8: Uint8Array<ArrayBuffer>): Promise<void> {
  const expiresAt = await deadline();
  cachedKey = await importSigningKey(pkcs8);
  await browser.storage.session.set({ [SESSION_KEY]: { pkcs8: base64.encode(pkcs8), expiresAt } satisfies Session });
  await browser.alarms.create(AUTO_LOCK_ALARM, { when: expiresAt });
  onChange();
}

/** Called after every lock / unlock (background broadcasts it to open pages). */
export function onLockChange(listener: () => void): void {
  onChange = listener;
}

export function exists(): Promise<boolean> {
  return serial(async () => (await readRecord()).record !== null);
}

/** Creates the owner key, encrypts it with `password`, and leaves the vault unlocked. Refuses to overwrite a vault. */
export function create(password: string): Promise<string> {
  return serial(async () => {
    if (password.length < MIN_PASSWORD_LENGTH) throw new Error(`Password must be at least ${MIN_PASSWORD_LENGTH} characters`);
    const current = await readRecord();
    if (current.record || current.corrupt) throw new Error('A wallet already exists in this browser');
    const { record, pkcs8 } = await createVaultRecord(password);
    await browser.storage.local.set({ [RECORD_KEY]: record });
    await startSession(pkcs8);
    return record.publicKey;
  });
}

/** Throws WrongPasswordError on a bad password. */
export function unlock(password: string): Promise<void> {
  return serial(async () => startSession(await decryptVaultRecord(await requireRecord(), password)));
}

/** Re-checks the password without changing lock state — required before high-risk owner signatures. */
export function verifyPassword(password: string): Promise<void> {
  return serial(async () => void (await decryptVaultRecord(await requireRecord(), password)));
}

/** Proves the owner is present: unlocks if locked, otherwise re-checks the password. One queue step, no gap. */
export function reauthenticate(password: string): Promise<void> {
  return serial(async () => {
    const pkcs8 = await decryptVaultRecord(await requireRecord(), password);
    if (!(await readSession())) await startSession(pkcs8);
  });
}

export function lock(): Promise<void> {
  return serial(lockNow);
}

/**
 * Deletes the key for good. Only for a key that never became an owner of a wallet the user wants (leaving a join);
 * the caller enforces that. Locks first, so no signing can race the removal.
 */
export function destroy(): Promise<void> {
  return serial(async () => {
    await lockNow();
    await browser.storage.local.remove(RECORD_KEY);
  });
}

export function isUnlocked(): Promise<boolean> {
  return serial(async () => (await readSession()) !== null);
}

export function getPublicKey(): Promise<string | null> {
  return serial(async () => (await readRecord()).record?.publicKey ?? null);
}

/** Extends the auto-lock deadline (user activity). No-op while locked. */
export function touch(): Promise<void> {
  return serial(async () => {
    const session = await readSession();
    if (!session) return;
    const expiresAt = await deadline();
    await browser.storage.session.set({ [SESSION_KEY]: { ...session, expiresAt } satisfies Session });
    await browser.alarms.create(AUTO_LOCK_ALARM, { when: expiresAt });
  });
}

/** ed25519-signs `message` with the owner key. Throws VaultLockedError while locked. */
export function signMessage(message: Uint8Array<ArrayBuffer>): Promise<Uint8Array<ArrayBuffer>> {
  return serial(async () => {
    const session = await readSession();
    if (!session) throw new VaultLockedError();
    cachedKey ??= await importSigningKey(base64.decode(session.pkcs8) as Uint8Array<ArrayBuffer>);
    return signEd25519(cachedKey, message);
  });
}

export function status(): Promise<VaultStatus> {
  return serial(async () => {
    const state = await readRecord();
    const session = state.record ? await readSession() : null;
    return {
      exists: state.record !== null || state.corrupt,
      corrupt: state.corrupt,
      unlocked: session !== null,
      publicKey: state.record?.publicKey ?? null,
      expiresAt: session?.expiresAt ?? null,
    };
  });
}

/** Called from the auto-lock alarm. Locks if the (possibly extended) deadline has passed, else re-arms. */
export function enforceAutoLock(): Promise<void> {
  return serial(async () => {
    const session = await readSession(); // locks (and notifies) when expired
    if (session) await browser.alarms.create(AUTO_LOCK_ALARM, { when: session.expiresAt });
  });
}

/** The record was removed (dev reset / storage cleared): drop any unlocked material. */
export function watchRecordRemoval(onRemoved: () => void): void {
  browser.storage.onChanged.addListener((changes, area) => {
    if (area === 'local' && RECORD_KEY in changes && changes[RECORD_KEY]?.newValue === undefined) {
      onRemoved();
      lock().catch((error: unknown) => console.warn('Lune: lock after vault removal failed', error));
    }
  });
}
