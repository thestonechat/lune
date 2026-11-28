/**
 * MOCK implementation of LuneApi — everything the server (and, for money and the spend cap, the chain) will do, simulated over chrome.storage.local.
 * Owner signatures are real: submitApproval verifies the vault's ed25519 signature against the owner public key.
 */
import { ownerConfirmationMessage, suggestedNameSchema, type Approval, type Contact, type LookalikeCheck, type Pairing } from '@lune/core/contracts';
import type { SolanaAddress } from '@lune/core/types';
import { base58, base64 } from '@scure/base';
import { findLookalike } from '@/lib/address';
import { pairingUrl } from '@/lib/env';
import type { LuneApi } from '../client';
import { buildApproval, executeApproval } from './approvals';
import { fromNow, MIN, SOL, SOL_CHANGE_24H_PCT, SOL_PRICE_USD, TUSD, units, type MockPairing, type MockState } from './data';
import { latency, onStateChanged, readState, update } from './store';
import { joinMock } from './join';
import { rulesMock } from './rules';
import { walletFlowsMock } from './wallet-flows';

const PHONE_CLAIMS_AFTER_MS = 8_000;
const PAIRING_TTL_MS = 5 * MIN;

function notFound(what: string): never {
  throw new Error(`${what} not found`);
}

function findApproval(state: MockState, id: string): Approval {
  return state.approvals.find((a) => a.id === id) ?? notFound('Approval');
}

function expireApprovals(state: MockState): void {
  const now = Date.now();
  for (const a of state.approvals) if (a.status === 'pending' && Date.parse(a.expiresAt) < now) a.status = 'expired';
}

/** Time-driven pairing simulation: the "phone" scans and creates a passkey a few seconds after the QR appears. */
function advancePairing(state: MockState, pairing: MockPairing): void {
  if (pairing.pinned) return;
  const now = Date.now();
  if ((pairing.status === 'pending' || pairing.status === 'claimed') && now > Date.parse(pairing.expiresAt)) {
    pairing.status = 'expired';
    return;
  }
  if (pairing.status === 'pending' && now - Date.parse(pairing.createdAt) > PHONE_CLAIMS_AFTER_MS) claimPairing(state, pairing);
}

export function claimPairing(state: MockState, pairing: MockPairing): void {
  const publicKey = `02${Array.from(crypto.getRandomValues(new Uint8Array(32)), (b) => b.toString(16).padStart(2, '0')).join('')}`;
  const approval = buildApproval({
    payload: { kind: 'add_signer', signerKind: 'owner_passkey', label: 'iPhone', publicKey },
    reason: 'A new device wants to co-own this wallet',
    requestedVia: 'extension',
  });
  state.approvals.unshift(approval);
  Object.assign(pairing, { status: 'claimed', device: { label: 'iPhone', publicKey }, approvalId: approval.id } satisfies Partial<Pairing>);
}

function checkAddress(state: MockState, address: SolanaAddress): LookalikeCheck {
  const known = state.contacts.flatMap((c) => c.addresses.map((a) => ({ name: c.name, address: a.address, contact: { id: c.id, name: c.name } })));
  const exact = known.find((k) => k.address === address);
  if (exact) return { address, verdict: 'known', matches: [{ address: exact.address, contact: exact.contact, sharedPrefix: 44, sharedSuffix: 44 }], warnings: [] };
  const look = findLookalike(address, known);
  if (look) {
    const match = known.find((k) => k.address === look.address)!;
    return {
      address,
      verdict: 'lookalike',
      matches: [{ address: match.address, contact: match.contact, sharedPrefix: 4, sharedSuffix: 4 }],
      warnings: [{ code: 'lookalike_address', severity: 'danger', message: `Looks like ${look.name}'s address but differs in the middle — possible address poisoning.` }],
    };
  }
  return { address, verdict: 'new', matches: [], warnings: [{ code: 'first_time_recipient', severity: 'info', message: "You've never paid this address before." }] };
}

async function verifyOwnerSignature(publicKey: string, message: string, signature: string): Promise<boolean> {
  const key = await crypto.subtle.importKey('raw', base58.decode(publicKey) as Uint8Array<ArrayBuffer>, { name: 'Ed25519' }, false, ['verify']);
  return crypto.subtle.verify({ name: 'Ed25519' }, key, base64.decode(signature) as Uint8Array<ArrayBuffer>, base64.decode(message) as Uint8Array<ArrayBuffer>);
}

export const mockApi: LuneApi = {
  ...walletFlowsMock,
  ...joinMock,
  ...rulesMock,
  async getWallet() {
    await latency();
    const state = await readState();
    if (!state.onboarded) return null;
    const tusd = Number(state.balances.tUSD) / 10 ** TUSD.decimals;
    const sol = Number(state.balances.SOL) / 10 ** SOL.decimals;
    const solUsd = sol * SOL_PRICE_USD;
    const change = solUsd - solUsd / (1 + SOL_CHANGE_24H_PCT / 100);
    return {
      wallet: state.wallet,
      balance: { token: TUSD, amount: state.balances.tUSD },
      portfolio: {
        totalUsd: tusd + solUsd,
        change24hUsd: change,
        change24hPct: (change / (tusd + solUsd - change)) * 100,
        updatedAt: new Date().toISOString(),
        holdings: [
          { token: TUSD, amount: state.balances.tUSD, priceUsd: 1, valueUsd: tusd, change24hPct: 0 },
          { token: SOL, amount: state.balances.SOL, priceUsd: SOL_PRICE_USD, valueUsd: solUsd, change24hPct: SOL_CHANGE_24H_PCT },
        ],
      },
    };
  },
  async getAllowance() {
    await latency(120);
    return (await readState()).allowance;
  },
  async listActivity() {
    await latency();
    return { items: (await readState()).activity, nextCursor: null };
  },
  async updateAllowance(request) {
    return update((state) => {
      const approval = buildApproval({
        payload: { kind: 'update_allowance', token: TUSD, previousPeriodLimit: state.allowance?.periodLimit ?? null, periodLimit: request.periodLimit, periodSeconds: request.periodSeconds },
        reason: 'Changes what Lune may spend without asking',
        requestedVia: 'extension',
      });
      state.approvals.unshift(approval);
      return approval;
    });
  },
  async onboard(request) {
    await latency(600);
    if (request.owner.type !== 'device') throw new Error('Mock supports device owners only');
    const owner = request.owner;
    return update((state) => {
      Object.assign(state, { onboarded: true, ownerPublicKey: owner.publicKey, displayName: request.displayName, allowance: null });
      const approval = buildApproval({
        payload: { kind: 'update_allowance', token: TUSD, previousPeriodLimit: null, periodLimit: units(50, TUSD), periodSeconds: 86_400 },
        reason: 'Switch Lune on with a daily allowance',
        requestedVia: 'extension',
      });
      state.approvals.unshift(approval);
      const now = new Date().toISOString();
      const session = { id: crypto.randomUUID(), kind: 'extension' as const, label: request.label, createdAt: now, lastUsedAt: null, expiresAt: null };
      return {
        session: { token: crypto.randomUUID().repeat(2), session },
        me: { user: { id: crypto.randomUUID(), displayName: request.displayName, locale: 'en' as const }, wallet: state.wallet, signers: [] },
        approval,
      };
    });
  },
  async listContacts() {
    await latency(160);
    return [...(await readState()).contacts].sort((a, b) => a.name.localeCompare(b.name));
  },
  async checkAddress({ address }) {
    return checkAddress(await readState(), address);
  },
  async saveContact(request) {
    await latency(300);
    return update((state) => {
      const lookalike = checkAddress(state, request.address);
      const existing = state.contacts.find((c) => c.id === request.contactId || c.name.toLowerCase() === request.name.toLowerCase());
      const now = new Date().toISOString();
      const address = { id: crypto.randomUUID(), network: 'devnet' as const, address: request.address, label: request.label ?? null, source: request.source, sourceUrl: request.sourceUrl ?? null, allowlist: 'pending_add' as const, createdAt: now };
      // Nothing is stored until an owner confirms: the contact below is the preview the approval will create.
      const contact: Contact = existing
        ? { ...existing, addresses: [...existing.addresses, address] }
        : { id: crypto.randomUUID(), kind: 'person', name: request.name, aliases: [], notes: null, addresses: [address], createdAt: now };
      const pending = state.approvals.find((a) => a.status === 'pending' && a.payload.kind === 'add_contact_address' && a.payload.address === request.address);
      if (pending) return { contact, approval: pending, lookalike };
      const approval = buildApproval({
        payload: { kind: 'add_contact_address', contactName: contact.name, address: request.address, sourceUrl: request.sourceUrl ?? null },
        reason: 'Confirms you saved this address',
        requestedVia: 'extension',
      });
      state.approvals.unshift(approval);
      return { contact, approval, lookalike };
    });
  },
  /** No model here: the author the page marks, when it reads as a name. */
  async suggestContactName({ author }) {
    await latency(180);
    return { name: suggestedNameSchema.safeParse(author ?? '').data ?? null };
  },
  async removeContactAddress(addressId) {
    return update((state) => {
      const contact = state.contacts.find((c) => c.addresses.some((a) => a.id === addressId)) ?? notFound('Address');
      const address = contact.addresses.find((a) => a.id === addressId)!;
      address.allowlist = 'pending_remove';
      const approval = buildApproval({ payload: { kind: 'remove_contact_address', contactName: contact.name, address: address.address }, reason: null, requestedVia: 'extension' });
      state.approvals.unshift(approval);
      return approval;
    });
  },
  async listApprovals(status) {
    await latency(160);
    return update((state) => {
      expireApprovals(state);
      return state.approvals.filter((a) => !status || a.status === status);
    });
  },
  async getApproval(id) {
    await latency(120);
    return update((state) => {
      expireApprovals(state);
      return findApproval(state, id);
    });
  },
  async prepareApproval(id, { signer }) {
    return update((state) => {
      const approval = findApproval(state, id);
      if (approval.status !== 'pending') throw new Error(`Approval is ${approval.status}`);
      if (signer.type !== 'device' || signer.publicKey !== state.ownerPublicKey) throw new Error('Signer is not an owner of this wallet');
      const requestId = crypto.randomUUID();
      const confirmation = approval.payload.kind === 'add_contact_address' || approval.payload.kind === 'remove_contact_address';
      const message = confirmation
        ? base64.encode(new TextEncoder().encode(ownerConfirmationMessage(id)))
        : base64.encode(crypto.getRandomValues(new Uint8Array(96))); // stands in for a serialized tx message
      state.signRequests[requestId] = { approvalId: id, message };
      return { type: 'device' as const, id: requestId, message, expiresAt: fromNow(MIN) };
    });
  },
  async submitApproval(id, { signature }) {
    const state = await readState();
    const { kind } = findApproval(state, id).payload;
    await latency(kind === 'add_contact_address' || kind === 'remove_contact_address' ? 150 : 700); // contact changes are plain writes, no transaction
    const request = state.signRequests[signature.id];
    if (!request || request.approvalId !== id || signature.type !== 'device') throw new Error('Unknown sign request');
    if (!(await verifyOwnerSignature(state.ownerPublicKey!, request.message, signature.signature))) throw new Error('Invalid owner signature');
    return update((fresh) => {
      delete fresh.signRequests[signature.id];
      const approval = findApproval(fresh, id);
      executeApproval(fresh, approval);
      return approval;
    });
  },
  async rejectApproval(id) {
    return update((state) => {
      const approval = findApproval(state, id);
      Object.assign(approval, { status: 'rejected', decidedAt: new Date().toISOString() } satisfies Partial<Approval>);
      return approval;
    });
  },
  async createPairing() {
    await latency(300);
    return update((state) => {
      const code = base58.encode(crypto.getRandomValues(new Uint8Array(9)));
      const pairing: MockPairing = { id: crypto.randomUUID(), status: 'pending', device: null, approvalId: null, expiresAt: fromNow(PAIRING_TTL_MS), url: pairingUrl(code), createdAt: new Date().toISOString(), pinned: false };
      state.pairings = [pairing];
      return { id: pairing.id, url: pairing.url, expiresAt: pairing.expiresAt };
    });
  },
  async getPairing(id) {
    return update((state) => {
      const pairing = state.pairings.find((p) => p.id === id) ?? notFound('Pairing');
      advancePairing(state, pairing);
      const { url: _url, createdAt: _createdAt, pinned: _pinned, ...view } = pairing;
      return view;
    });
  },
  subscribe: onStateChanged,
};
