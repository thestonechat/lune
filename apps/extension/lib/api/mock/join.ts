/**
 * MOCK "I already have Lune" (POST /api/join, GET /api/join/status, GET|accept|reject /api/join/:code) with the
 * server's shapes. Stateless on purpose: the new device's token carries what the mock needs, and the owner side treats
 * any well-formed code as a request from another browser.
 */
import { JOIN_CODE_ALPHABET, type Join, type JoinStatus } from '@lune/core/contracts';
import { APP_URL } from '@/lib/env';
import type { LuneApi } from '../client';
import { buildApproval } from './approvals';
import { ADDRESSES, fromNow, MIN, seedAllowance } from './data';
import { latency, readState, update } from './store';

/** When the "other device" accepts the code, then signs, in the mock. */
const ACCEPTED_AFTER_MS = 5_000;
const APPROVED_AFTER_MS = 12_000;
const TTL_MS = 10 * MIN;
const ASKING_DEVICE = { label: 'Chrome on MacBook', kind: 'owner_device', publicKey: 'Hq3F9tYw2pVd8XkRmB6nZc4LsJ7aE1uQoN5gTyWiKfD' } as const;

function randomCode(): string {
  return Array.from(crypto.getRandomValues(new Uint8Array(8)), (b) => JOIN_CODE_ALPHABET[b % JOIN_CODE_ALPHABET.length]).join('');
}

const tokenOf = (createdAt: number, publicKey: string) => `mock-join.${createdAt}.${publicKey}`;

function parseToken(token: string): { createdAt: number; publicKey: string } {
  const [, createdAt, publicKey] = token.split('.');
  return { createdAt: Number(createdAt), publicKey: publicKey ?? '' };
}

/** A pending request from another browser, as the owner device sees it. */
function askingJoin(status: Join['status'], approvalId: string | null = null): Join {
  return { id: crypto.randomUUID(), status, device: ASKING_DEVICE, createdAt: new Date(Date.now() - MIN).toISOString(), expiresAt: fromNow(TTL_MS), approvalId };
}

export const joinMock: Pick<LuneApi, 'createJoin' | 'getJoinStatus' | 'getJoin' | 'acceptJoin' | 'rejectJoin' | 'cancelJoin'> = {
  async createJoin({ owner }) {
    await latency(400);
    if (owner.type !== 'device') throw new Error('Mock supports device keys only');
    const code = randomCode();
    return { code, url: `${APP_URL.replace(/\/$/, '')}/link/${code}`, joinToken: tokenOf(Date.now(), owner.publicKey), publicKey: owner.publicKey, expiresAt: fromNow(TTL_MS) };
  },

  async getJoinStatus(joinToken): Promise<JoinStatus> {
    await latency(150);
    const { createdAt, publicKey } = parseToken(joinToken);
    if (Date.now() - createdAt > TTL_MS) return { status: 'expired', session: null };
    if (Date.now() - createdAt < ACCEPTED_AFTER_MS) return { status: 'pending', session: null };
    const wallet = { displayName: (await readState()).displayName, vaultAddress: ADDRESSES.giorgi };
    if (Date.now() - createdAt < APPROVED_AFTER_MS) return { status: 'claimed', session: null, wallet };
    // The owner approved: this browser's key now co-owns the (mock) wallet.
    await update((state) => {
      Object.assign(state, { onboarded: true, ownerPublicKey: publicKey, allowance: state.allowance ?? seedAllowance() });
    });
    const now = new Date().toISOString();
    return { status: 'completed', wallet, session: { token: `mock-session-${crypto.randomUUID()}`, session: { id: crypto.randomUUID(), kind: 'extension', label: 'Browser extension', createdAt: now, lastUsedAt: null, expiresAt: null } } };
  },

  async getJoin() {
    await latency();
    return askingJoin('pending');
  },

  async acceptJoin() {
    await latency(400);
    return update((state) => {
      const approval = buildApproval({
        payload: { kind: 'add_signer', signerKind: ASKING_DEVICE.kind, label: ASKING_DEVICE.label, publicKey: ASKING_DEVICE.publicKey, requestedByNewDevice: true },
        reason: 'A device asked to join this wallet',
        requestedVia: 'extension',
      });
      state.approvals.unshift(approval);
      // No `sign` here: the caller falls back to the regular prepare, which the mock implements.
      return { ...askingJoin('claimed', approval.id), approval };
    });
  },

  async rejectJoin() {
    await latency();
    return askingJoin('rejected');
  },

  async cancelJoin(joinToken): Promise<JoinStatus> {
    await latency();
    if (Date.now() - parseToken(joinToken).createdAt >= APPROVED_AFTER_MS) throw new Error('An owner already approved this browser');
    return { status: 'rejected', session: null, cancelled: true };
  },
};
