/**
 * Owner-key vault. BACKGROUND SERVICE WORKER ONLY — UI contexts talk to it through lib/messaging.ts.
 *
 * At rest:   encrypted record in chrome.storage.local (see crypto.ts for the scheme).
 * Unlocked:  decrypted PKCS#8 in chrome.storage.session (memory-only, cleared on browser restart, not readable by
 *            content scripts) so the wallet survives service-worker restarts; a non-extractable CryptoKey is cached
 *            in this module. Both are wiped on lock(), on auto-lock, and when the record disappears.
 * Touch ID:  optional second wrap of the same key (touchId.ts); an owner proof is the password or Touch ID's PRF output.
 * Auto-lock: unlocked state carries a deadline, extended by touch(); a chrome.alarms alarm enforces it.
 * Grace:     after a contact save confirmed inside a page, more saves from that tab and site skip the confirmation
 *            for 5 minutes. It lives in the unlocked session, so locking (by hand or auto-lock) ends it.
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
import { openWithTouchId, readTouchId, removeTouchId, sealWithTouchId, TouchIdFailedError, writeTouchId, type TouchIdRequest } from './touchId';

const RECORD_KEY = 'lune:vault';
const SESSION_KEY = 'lune:vault-session';
export const AUTO_LOCK_ALARM = 'lune:auto-lock';
export const MIN_PASSWORD_LENGTH = 8;
export const CONTACT_GRACE_MS = 5 * 60_000;

/** Where a contact-save grace was earned: the tab and the site (page origin) the owner confirmed a save in. */
const graceScopeSchema = z.object({ tabId: z.number(), origin: z.string() });
export type GraceScope = z.infer<typeof graceScopeSchema>;

const sessionSchema = z.object({ pkcs8: z.base64(), expiresAt: z.number(), contactGrace: graceScopeSchema.extend({ until: z.number() }).optional() });
type Session = z.infer<typeof sessionSchema>;

export interface VaultStatus {
  exists: boolean;
  /** A record exists but can't be read (tampered / unknown format). Nothing can be signed. */
  corrupt: boolean;
  unlocked: boolean;
  publicKey: string | null;
  /** Epoch ms when auto-lock fires; null while locked. */
  expiresAt: number | null;
  /** Touch ID can open the key (enrolled in Settings). */
  touchId: boolean;
  /** Epoch ms until which contact saves from the asking tab and site go through without asking; null when it has no grace. */
  contactGraceUntil: number | null;
}

/** How the owner proves they are here: their password, or Touch ID's PRF output (base64) — both open the same key. */
export type OwnerProof = { password: string } | { touchId: string };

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

/** Opens the owner key with either proof. */
async function openKey(record: VaultRecord, proof: OwnerProof): Promise<Uint8Array<ArrayBuffer>> {
  if ('password' in proof) return decryptVaultRecord(record, proof.password);
  const touchId = await readTouchId();
  if (touchId?.publicKey !== record.publicKey) throw new TouchIdFailedError();
  return openWithTouchId(touchId, proof.touchId);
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
    await removeTouchId(); // a leftover from an earlier key would never open this one
    await browser.storage.local.set({ [RECORD_KEY]: record });
    await startSession(pkcs8);
    return record.publicKey;
  });
}

/** Throws WrongPasswordError / TouchIdFailedError on a bad proof. */
export function unlock(proof: OwnerProof): Promise<void> {
  return serial(async () => startSession(await openKey(await requireRecord(), proof)));
}

/** Re-checks the password without changing lock state — required before high-risk owner signatures. */
export function verifyPassword(password: string): Promise<void> {
  return serial(async () => void (await decryptVaultRecord(await requireRecord(), password)));
}

/** Proves the owner is present: unlocks if locked, otherwise re-checks the proof. One queue step, no gap. */
export function reauthenticate(proof: OwnerProof): Promise<void> {
  return serial(async () => {
    const pkcs8 = await openKey(await requireRecord(), proof);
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
    await Promise.all([browser.storage.local.remove(RECORD_KEY), removeTouchId()]);
  });
}

/** Wraps the key for Touch ID too. The password proves the owner set it up; `prf` came from that credential. */
export function enrollTouchId(password: string, credentialId: string, salt: string, prf: string): Promise<void> {
  return serial(async () => {
    const record = await requireRecord();
    const pkcs8 = await decryptVaultRecord(record, password);
    await writeTouchId(await sealWithTouchId(pkcs8, prf, { publicKey: record.publicKey, credentialId, salt }));
    onChange();
  });
}

export function disableTouchId(): Promise<void> {
  return serial(async () => {
    await removeTouchId();
    onChange();
  });
}

/** The credential and PRF input a page asks the authenticator with, or null when Touch ID is off. */
export function touchIdRequest(): Promise<TouchIdRequest | null> {
  return serial(async () => {
    const [record, touchId] = await Promise.all([readRecord(), readTouchId()]);
    return touchId && touchId.publicKey === record.record?.publicKey ? { credentialId: touchId.credentialId, salt: touchId.salt } : null;
  });
}

/** When the grace ends for `scope` (epoch ms), or null: a grace is only ever good in the tab and site that earned it. */
function graceUntil(session: Session | null, scope: GraceScope | null): number | null {
  const grace = session?.contactGrace;
  return grace && scope && grace.until > Date.now() && grace.tabId === scope.tabId && grace.origin === scope.origin ? grace.until : null;
}

/** After the owner confirmed a contact save in `scope`: more saves from there go through without asking until the grace (or the session) ends. */
export function startContactGrace(scope: GraceScope): Promise<void> {
  return serial(async () => {
    const session = await readSession();
    if (!session) return;
    await browser.storage.session.set({ [SESSION_KEY]: { ...session, contactGrace: { ...scope, until: Date.now() + CONTACT_GRACE_MS } } satisfies Session });
    onChange();
  });
}

export function contactGraceActive(scope: GraceScope | null): Promise<boolean> {
  return serial(async () => graceUntil(await readSession(), scope) !== null);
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

/** `scope` = the tab and site that asks, when a web page does: it is told about its own grace only. */
export function status(scope: GraceScope | null = null): Promise<VaultStatus> {
  return serial(async () => {
    const state = await readRecord();
    const session = state.record ? await readSession() : null;
    const touchId = await readTouchId();
    return {
      exists: state.record !== null || state.corrupt,
      corrupt: state.corrupt,
      unlocked: session !== null,
      publicKey: state.record?.publicKey ?? null,
      expiresAt: session?.expiresAt ?? null,
      touchId: !!touchId && touchId.publicKey === state.record?.publicKey,
      contactGraceUntil: graceUntil(session, scope),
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
      removeTouchId().catch((error: unknown) => console.warn('Lune: Touch ID cleanup failed', error));
      lock().catch((error: unknown) => console.warn('Lune: lock after vault removal failed', error));
    }
  });
}
