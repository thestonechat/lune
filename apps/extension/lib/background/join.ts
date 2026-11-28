/**
 * "I already have Lune", both sides. The new browser makes its key, proves it holds it and gets a code to show; an
 * owner device accepts that code and signs the new key onto the wallet (`add_signer`); the new browser then receives
 * its session. The join token is a secret: it stays in storage.session and never reaches a page.
 */
import type { Approval, JoinCreated, JoinStatus, PairingStatus } from '@lune/core/contracts';
import { browser } from 'wxt/browser';
import { readToken, writeToken } from '@/lib/api/auth';
import { api } from '@/lib/api/client';
import { ApiRequestError } from '@/lib/api/http';
import { MessageError } from '@/lib/messaging';
import { clearCache } from '@/lib/query-cache';
import * as vault from '@/lib/vault/vault';
import { deviceSigner, reauthenticate, signApproval, signPrepared } from './owner';
import { proveDeviceKey, settingUp } from './session';

const JOIN_KEY = 'lune:join';

/** What a page may see of a join request (everything but the token). */
export type JoinStarted = Omit<JoinCreated, 'joinToken'>;

const publicPart = ({ joinToken: _secret, ...join }: JoinCreated): JoinStarted => join;

async function readJoin(): Promise<JoinCreated | null> {
  return ((await browser.storage.session.get(JOIN_KEY))[JOIN_KEY] as JoinCreated | undefined) ?? null;
}

/** A join request is waiting: this key's session will come from the owner's approval. */
export const joinPending = async (): Promise<boolean> => (await readJoin()) !== null;

/**
 * New browser: with `password`, creates the device key (or unlocks the one made by an earlier attempt); without it
 * (a fresh code after expiry), Lune must already be unlocked. Then asks to join.
 */
export function startJoin(label: string, password?: string): Promise<JoinStarted> {
  return settingUp(requestJoin(label, password), () => null);
}

async function requestJoin(label: string, password?: string): Promise<JoinStarted> {
  if (password !== undefined) {
    if (await vault.exists()) await vault.unlock({ password });
    else {
      await vault.create(password);
      await Promise.all([writeToken(null), clearCache()]);
    }
  } else if (!(await vault.isUnlocked())) throw new MessageError('Unlock Lune to continue', 'locked');

  const join = await api.createJoin({ owner: { type: 'device', ...(await proveDeviceKey()) }, label });
  await browser.storage.session.set({ [JOIN_KEY]: join });
  return publicPart(join);
}

export interface JoinProgress {
  status: PairingStatus;
  join: JoinStarted | null;
  /** The wallet that accepted the code, from "claimed" on — the user checks it is theirs. */
  walletName: string | null;
  /** "rejected" because this device withdrew the request ("Not my wallet", cancel), not because an owner said no. */
  cancelled: boolean;
}

/** A code the server no longer knows (expired, used up) reads as expired; other failures are retried by polling. */
async function fetchStatus(joinToken: string): Promise<JoinStatus> {
  try {
    return await api.getJoinStatus(joinToken);
  } catch (error) {
    if (error instanceof ApiRequestError && (error.code === 'expired' || error.code === 'not_found')) return { status: 'expired', session: null };
    throw error;
  }
}

/** New browser, polled: once an owner has signed, keeps the session it is handed. */
export async function joinStatus(): Promise<JoinProgress> {
  const join = await readJoin();
  if (!join) return { status: 'expired', join: null, walletName: null, cancelled: false };
  const { status, session, wallet, cancelled } = await fetchStatus(join.joinToken);
  if (session) await writeToken(session.token);
  if (status !== 'pending' && status !== 'claimed') await browser.storage.session.remove(JOIN_KEY);
  return { status, join: publicPart(join), walletName: wallet?.displayName ?? null, cancelled: !!cancelled };
}

/**
 * New browser, "Not my wallet": someone else may have accepted the code, so this key could end up on a stranger's
 * wallet — delete it with the vault. Only while a join is in progress and before this browser has a session, so it
 * can never wipe the key of a wallet the user already uses here.
 */
export async function leaveJoin(): Promise<void> {
  const join = await readJoin();
  if (!join || (await readToken())) throw new MessageError('There is no join to leave', 'forbidden');
  try {
    await api.cancelJoin(join.joinToken);
  } catch (error) {
    // Already signed onto that wallet: wiping would only lose the key. Keep it; the owner can remove this device.
    if (error instanceof ApiRequestError && error.code === 'conflict') {
      throw new MessageError('An owner already approved this browser, so it is now part of that wallet. Remove it from there if it is not yours.', 'conflict');
    }
    // Anything else (expired, unreachable): deleting the key below is what keeps the user safe.
  }
  await browser.storage.session.remove(JOIN_KEY);
  await vault.destroy();
  await Promise.all([writeToken(null), clearCache()]);
}

/**
 * Owner device: accept the code and sign in one step — the server answers with what to sign, which is checked
 * against the key it showed before anything is signed.
 */
export async function approveJoin(code: string, proof: vault.OwnerProof): Promise<Approval> {
  await reauthenticate(proof);
  const accepted = await api.acceptJoin(code, { signer: await deviceSigner() });
  const { approval } = accepted;
  if (approval.payload.kind !== 'add_signer' || approval.payload.publicKey !== accepted.device.publicKey) {
    throw new MessageError('The approval does not match this device — refusing to sign', 'forbidden');
  }
  return accepted.sign ? signPrepared(approval, accepted.sign) : signApproval(approval.id);
}
