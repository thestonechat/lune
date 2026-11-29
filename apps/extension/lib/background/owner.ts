/** Owner-signed actions. Background only: this is where the vault key meets the API (prepare → sign → submit). */
import { ownerConfirmationMessage, type Approval, type OnboardingResponse, type OwnerSigner, type OwnerSignRequest } from '@lune/core/contracts';
import { asSolanaAddress, type SolanaAddress } from '@lune/core/types';
import { base64 } from '@scure/base';
import { writeToken } from '@/lib/api/auth';
import { currentBackend } from '@/lib/api/backend';
import { api } from '@/lib/api/client';
import { clearCache } from '@/lib/query-cache';
import { MessageError } from '@/lib/messaging';
import * as vault from '@/lib/vault/vault';
import { proveDeviceKey, settingUp } from './session';

const utf8 = new TextEncoder();
/** Lune's text-message prefixes (login challenges, owner confirmations) — never valid inside a transaction signature request. */
const TEXT_PREFIX = utf8.encode('lune:');
/** Kinds that change Lune's own data: the owner signs a confirmation text, not a transaction. */
const CONFIRMATION_KINDS = new Set<Approval['payload']['kind']>(['add_contact_address', 'remove_contact_address']);

function startsWith(bytes: Uint8Array, prefix: Uint8Array): boolean {
  return bytes.length >= prefix.length && prefix.every((b, i) => bytes[i] === b);
}

function equalBytes(a: Uint8Array, b: Uint8Array): boolean {
  return a.length === b.length && startsWith(a, b);
}

/**
 * Domain separation, checked against the approval we show (not just what the server sent): a contact change must be
 * exactly `lune:confirm:<id>`; a transaction must not be any Lune text message (login / confirmation).
 */
function assertSignable(approval: Approval, message: Uint8Array): void {
  if (CONFIRMATION_KINDS.has(approval.payload.kind)) {
    if (!equalBytes(message, utf8.encode(ownerConfirmationMessage(approval.id)))) {
      throw new MessageError('Unexpected confirmation message — refusing to sign', 'forbidden');
    }
  } else if (startsWith(message, TEXT_PREFIX)) {
    throw new MessageError('Refusing to sign a Lune text message as a transaction', 'forbidden');
  }
}

async function requirePublicKey(): Promise<SolanaAddress> {
  const publicKey = await vault.getPublicKey();
  if (!publicKey) throw new MessageError('No wallet in this browser', 'invalid');
  return asSolanaAddress(publicKey);
}

export async function requireUnlocked(): Promise<void> {
  if (!(await vault.isUnlocked())) throw new MessageError('Unlock Lune to continue', 'locked');
  await vault.touch();
}

/** Proves the owner is present: unlocks if needed, otherwise re-checks the proof. */
export function reauthenticate(proof: vault.OwnerProof): Promise<void> {
  return vault.reauthenticate(proof);
}

/** Signs and submits what the server asked this device to sign for `approval` (from prepare, or a one-shot accept). */
export async function signPrepared(approval: Approval, request: OwnerSignRequest): Promise<Approval> {
  if (request.type !== 'device') throw new MessageError('This approval needs a passkey, not this browser', 'invalid');
  const message = base64.decode(request.message) as Uint8Array<ArrayBuffer>;
  assertSignable(approval, message);
  const signature = await vault.signMessage(message);
  return api.submitApproval(approval.id, { signature: { type: 'device', id: request.id, signature: base64.encode(signature) } });
}

/** The device owner key as a signer (prepare / one-shot accept). */
export async function deviceSigner(): Promise<OwnerSigner> {
  return { type: 'device', publicKey: await requirePublicKey() };
}

/** Signs and submits one pending approval with the device owner key (transaction bytes or a confirmation text). */
export async function signApproval(approvalId: string): Promise<Approval> {
  const approval = await api.getApproval(approvalId);
  return signPrepared(approval, await api.prepareApproval(approvalId, { signer: await deviceSigner() }));
}

/**
 * Onboarding: owner key → smart account → AI allowance. Resumable at every step: an existing key is unlocked with the
 * same password, an existing wallet is not created twice, and the allowance is (re)granted until it matches.
 */
/** Creates the account (with a new key when `password` is given). The caller keeps the session it returns. */
async function onboard(password: string | null, displayName: string, allowancePerDay: string): Promise<OnboardingResponse> {
  if (password !== null) {
    await vault.create(password);
    // A session or cached data from an earlier key belongs to another wallet.
    await Promise.all([writeToken(null), clearCache()]);
  }
  // The server opens a wallet only for a key its holder proves to have: a fresh challenge, signed, as for signing in.
  // (The dev mock checks nothing, and must work with no server to ask for a challenge.)
  const proof = (await currentBackend()) === 'mock' ? { publicKey: await requirePublicKey(), challenge: 'lune:login:mock', signature: '' } : await proveDeviceKey();
  return api.onboard({ displayName, owner: { type: 'device', ...proof }, label: 'Browser extension', periodLimit: allowancePerDay });
}

export async function setupWallet(password: string, displayName: string, allowancePerDay: string): Promise<void> {
  const resuming = await vault.exists();
  if (resuming) await vault.unlock({ password });
  // A fresh key has no wallet: no need to ask (a login attempt) before onboarding.
  if (!resuming || !(await api.getWallet())) {
    const onboarding = await settingUp(onboard(resuming ? null : password, displayName, allowancePerDay), (o) => o.session);
    await signApproval(onboarding.approval.id);
  }
  if ((await api.getAllowance())?.periodLimit === allowancePerDay) return;
  // Resuming: sign the allowance change already waiting (e.g. onboarding's), else ask for one.
  const waiting = (await api.listApprovals('pending')).find((a) => a.payload.kind === 'update_allowance' && a.payload.periodLimit === allowancePerDay);
  await signApproval((waiting ?? (await api.updateAllowance({ periodLimit: allowancePerDay, periodSeconds: 86_400 }))).id);
}
