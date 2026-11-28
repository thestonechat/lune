/**
 * Touch ID in extension pages (WebAuthn has no service-worker API). The passkey belongs to this extension's origin
 * (RP ID = the extension ID); its PRF output is handed to the background, which unwraps the owner key with it
 * (lib/vault/touchId.ts). In-page frames need `allow="publickey-credentials-get"` on their iframe.
 */
import { base64, base64urlnopad } from '@scure/base';
import { browser } from 'wxt/browser';
import { send } from '@/lib/messaging';
import type { TouchIdRequest } from '@/lib/vault/touchId';
import type { OwnerProof, VaultStatus } from '@/lib/vault/vault';

export class TouchIdUnavailableError extends Error {
  constructor() {
    super("Touch ID on this device can't protect Lune's key (it lacks the PRF feature). Keep using your password.");
    this.name = 'TouchIdUnavailableError';
  }
}

const random = (length: number) => crypto.getRandomValues(new Uint8Array(length));
const bytesOf = (source: BufferSource) => new Uint8Array(ArrayBuffer.isView(source) ? source.buffer.slice(source.byteOffset, source.byteOffset + source.byteLength) : source);

async function evaluate(credentialId: Uint8Array<ArrayBuffer>, salt: Uint8Array<ArrayBuffer>): Promise<Uint8Array> {
  const assertion = (await navigator.credentials.get({
    publicKey: {
      rpId: browser.runtime.id,
      challenge: random(32),
      allowCredentials: [{ type: 'public-key', id: credentialId }],
      userVerification: 'required',
      extensions: { prf: { eval: { first: salt } } },
    },
  })) as PublicKeyCredential | null;
  const first = assertion?.getClientExtensionResults().prf?.results?.first;
  if (!first) throw new TouchIdUnavailableError();
  return bytesOf(first);
}

/** Touch ID → the proof the background accepts in place of the password. Throws DOMException NotAllowedError on cancel. */
export async function touchIdProof(request: TouchIdRequest): Promise<OwnerProof> {
  const prf = await evaluate(base64urlnopad.decode(request.credentialId.replace(/=+$/, '')) as Uint8Array<ArrayBuffer>, base64.decode(request.salt) as Uint8Array<ArrayBuffer>);
  return { touchId: base64.encode(prf) };
}

/** Settings: password once → a Touch ID passkey for this extension → the key wrapped for it. */
export async function enrollTouchId(password: string): Promise<VaultStatus> {
  await send({ type: 'vault.checkPassword', password });
  const salt = random(32);
  const credential = (await navigator.credentials.create({
    publicKey: {
      rp: { id: browser.runtime.id, name: 'Lune' },
      user: { id: random(16), name: 'Lune owner key', displayName: 'Lune' },
      challenge: random(32),
      pubKeyCredParams: [
        { type: 'public-key', alg: -7 },
        { type: 'public-key', alg: -257 },
      ],
      authenticatorSelection: { authenticatorAttachment: 'platform', userVerification: 'required', residentKey: 'preferred' },
      extensions: { prf: { eval: { first: salt } } },
    },
  })) as PublicKeyCredential | null;
  const results = credential?.getClientExtensionResults().prf;
  if (!credential || !results?.enabled) throw new TouchIdUnavailableError();
  const rawId = new Uint8Array(credential.rawId);
  // Some authenticators only evaluate PRF on assertions: one more touch then.
  const prf = results.results?.first ? bytesOf(results.results.first) : await evaluate(rawId, salt);
  return send({ type: 'touchId.enroll', password, credentialId: base64urlnopad.encode(rawId), salt: base64.encode(salt), prf: base64.encode(prf) });
}

/** A people-readable reason a Touch ID attempt didn't produce a proof. */
export function describeTouchIdError(error: unknown): string {
  if (error instanceof TouchIdUnavailableError) return error.message;
  if (error instanceof DOMException && error.name === 'NotAllowedError') return 'Touch ID was cancelled or timed out.';
  if (error instanceof DOMException && error.name === 'SecurityError') return "Touch ID isn't allowed here. Use your password.";
  return error instanceof Error ? error.message : 'Touch ID failed. Use your password.';
}
