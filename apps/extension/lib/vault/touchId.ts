/**
 * Touch ID as a second key to the same vault. BACKGROUND SERVICE WORKER ONLY.
 *
 *   passkey     a platform WebAuthn credential (Touch ID) for this extension's origin, made in an extension page
 *   PRF         the WebAuthn `prf` extension: the authenticator returns HMAC(secret, salt) only after Touch ID
 *   wrap key    HKDF-SHA256(PRF output) → AES-256-GCM, AAD binds it to the vault's public key + the credential
 *
 * The wrapped copy of the PKCS#8 owner key lives next to the password-encrypted one in chrome.storage.local. Without
 * the authenticator and the owner's finger it can't be opened — this is a real unlock, not a UI gate. Pages only ever
 * see the PRF output for the one request they make; it is never stored.
 */
import { base64 } from '@scure/base';
import { browser } from 'wxt/browser';
import { z } from 'zod';

const RECORD_KEY = 'lune:touch-id';
const IV_BYTES = 12;
export const PRF_BYTES = 32;

export const touchIdRecordSchema = z.object({
  version: z.literal(1),
  /** The vault key this copy opens (must match the vault record). */
  publicKey: z.string(),
  credentialId: z.base64url(),
  /** PRF input, fixed for this enrollment: the same finger always yields the same wrap key. */
  salt: z.base64(),
  iv: z.base64(),
  ciphertext: z.base64(),
});
export type TouchIdRecord = z.infer<typeof touchIdRecordSchema>;

/** What a page needs to ask the authenticator (nothing secret). */
export type TouchIdRequest = Pick<TouchIdRecord, 'credentialId' | 'salt'>;

export class TouchIdFailedError extends Error {
  constructor() {
    super('Touch ID did not open the key');
    this.name = 'TouchIdFailedError';
  }
}

const utf8 = new TextEncoder();
const bytes = (b64: string) => base64.decode(b64) as Uint8Array<ArrayBuffer>;

function additionalData({ publicKey, credentialId }: Pick<TouchIdRecord, 'publicKey' | 'credentialId'>): Uint8Array<ArrayBuffer> {
  return utf8.encode(`lune-touch-id:v1:${publicKey}:${credentialId}`);
}

async function wrapKey(prf: Uint8Array<ArrayBuffer>): Promise<CryptoKey> {
  if (prf.length !== PRF_BYTES) throw new TouchIdFailedError();
  const material = await crypto.subtle.importKey('raw', prf, 'HKDF', false, ['deriveKey']);
  return crypto.subtle.deriveKey(
    { name: 'HKDF', hash: 'SHA-256', salt: new Uint8Array(), info: utf8.encode('lune-touch-id:v1') },
    material,
    { name: 'AES-GCM', length: 256 },
    false,
    ['encrypt', 'decrypt'],
  );
}

export async function sealWithTouchId(pkcs8: Uint8Array<ArrayBuffer>, prf: string, binding: Omit<TouchIdRecord, 'version' | 'iv' | 'ciphertext'>): Promise<TouchIdRecord> {
  const iv = crypto.getRandomValues(new Uint8Array(IV_BYTES));
  const ciphertext = await crypto.subtle.encrypt({ name: 'AES-GCM', iv, additionalData: additionalData(binding) }, await wrapKey(bytes(prf)), pkcs8);
  return { version: 1, ...binding, iv: base64.encode(iv), ciphertext: base64.encode(new Uint8Array(ciphertext)) };
}

/** The PKCS#8 owner key, or TouchIdFailedError (another credential/finger, tampered record). */
export async function openWithTouchId(record: TouchIdRecord, prf: string): Promise<Uint8Array<ArrayBuffer>> {
  try {
    const plain = await crypto.subtle.decrypt(
      { name: 'AES-GCM', iv: bytes(record.iv), additionalData: additionalData(record) },
      await wrapKey(bytes(prf)),
      bytes(record.ciphertext),
    );
    return new Uint8Array(plain);
  } catch {
    throw new TouchIdFailedError();
  }
}

export async function readTouchId(): Promise<TouchIdRecord | null> {
  return touchIdRecordSchema.safeParse((await browser.storage.local.get(RECORD_KEY))[RECORD_KEY]).data ?? null;
}

export function writeTouchId(record: TouchIdRecord): Promise<void> {
  return browser.storage.local.set({ [RECORD_KEY]: record });
}

export function removeTouchId(): Promise<void> {
  return browser.storage.local.remove(RECORD_KEY);
}
