/** MOCK — dev scenario helpers for the scenario switcher (imported only from dev-only code). */
import type { ActivityItem, PairingCreated, PairingStatus } from '@lune/core/contracts';
import { base58 } from '@scure/base';
import { pairingUrl } from '@/lib/env';
import { manipulatedApproval, paymentApproval, swapApproval } from './approvals';
import { ADDRESSES, ago, blockedAttack, fromNow, HOUR, MIN, money, nextSignature, overLimitAttempt, seedAllowance, SOL, TUSD, units, type MockPairing } from './data';
import { claimPairing } from './index';
import { resetState, update } from './store';

export const resetMock = resetState;

/** Seeds a pending approval and returns its id. */
export function seedApproval(kind: 'normal' | 'manipulated'): Promise<string> {
  return update((state) => {
    const approval = kind === 'normal' ? swapApproval() : manipulatedApproval();
    state.approvals.unshift(approval);
    return approval.id;
  });
}

/** Both kinds of blocked attempt, newest first: an unknown recipient (Lune, no tx) and an over-limit payment (chain, failed tx). */
export function seedBlockedAttack(): Promise<void> {
  return update((state) => {
    state.activity.unshift(blockedAttack(new Date().toISOString()), overLimitAttempt({ at: ago(MIN), signature: nextSignature(state.txCounter++) }));
  });
}

/** Overflow stress test: huge balances, long names/memos/symbols, many rows, a long pending approval. */
export function seedLongContent(): Promise<string> {
  return update((state) => {
    const longName = 'Bartholomew Montgomery-Abernathy III (Supra House Tbilisi)';
    const longToken = { ...SOL, symbol: 'WRAPPEDBONKX', name: 'Wrapped Bonk Experimental Token' };
    const to = { address: ADDRESSES.giorgi, name: longName, contactId: null };
    state.balances = { tUSD: units(1_234_567.89, TUSD), SOL: units(98_765.4321, SOL) };
    state.allowance = { ...seedAllowance(10_000, 9_876.54), allowlistOnly: false };
    state.contacts.push(
      ...[longName, 'Ketevan Chkheidze-Dadiani Gallery & Wine Bar', 'X'].map((name, i) => ({
        ...state.contacts[i % state.contacts.length]!,
        id: crypto.randomUUID(),
        addresses: state.contacts[i % state.contacts.length]!.addresses.map((address) => ({ ...address, id: crypto.randomUUID() })),
        name,
        aliases: ['the very long alias that keeps going'],
      })),
    );
    const payment = (i: number): ActivityItem => ({
      id: crypto.randomUUID(),
      at: ago((i + 1) * 3 * HOUR),
      status: 'confirmed',
      signer: i % 2 ? 'owner' : 'ai_agent',
      signature: nextSignature(i),
      explorerUrl: null,
      type: 'payment',
      direction: i % 3 ? 'outgoing' : 'incoming',
      amount: money(123_456.78 + i, TUSD),
      counterparty: to,
      memo: 'Invoice #2026-11-0042 for the full brand identity redesign, three rounds of revisions and print files',
    });
    state.activity.unshift(
      {
        id: crypto.randomUUID(),
        at: ago(MIN),
        status: 'confirmed',
        signer: 'owner',
        signature: nextSignature(1),
        explorerUrl: null,
        type: 'swap',
        sold: money(987_654.32, TUSD),
        bought: money(12_345_678.9, longToken),
      },
      overLimitAttempt({ amount: 99_999.99, to }),
      ...Array.from({ length: 12 }, (_, i) => payment(i)),
    );
    state.activity.sort((a, b) => Date.parse(b.at) - Date.parse(a.at)); // the feed is newest first
    const approval = paymentApproval(ADDRESSES.giorgi, longName, 456_789.12, 'Over your $10,000 daily limit and the recipient was added less than an hour ago from a web page');
    if (approval.payload.kind === 'payment') approval.payload.memo = 'Quarterly retainer for Bartholomew Montgomery-Abernathy III, covering October through December';
    approval.simulation!.warnings.push({ code: 'drains_balance', severity: 'danger', message: 'This would move more than a third of your entire tUSD balance in a single transaction, which is unusual.' });
    state.approvals.unshift(approval, manipulatedApproval(), swapApproval());
    return approval.id;
  });
}

/** Creates a pairing in the given state. `pending` runs the normal timed simulation; others are pinned. */
export function seedPairing(status: Extract<PairingStatus, 'pending' | 'claimed' | 'completed' | 'expired'>): Promise<PairingCreated> {
  return update((state) => {
    const code = base58.encode(crypto.getRandomValues(new Uint8Array(9)));
    const pairing: MockPairing = {
      id: crypto.randomUUID(),
      status: 'pending',
      device: null,
      approvalId: null,
      expiresAt: fromNow(5 * MIN),
      url: pairingUrl(code),
      createdAt: new Date().toISOString(),
      pinned: status !== 'pending',
    };
    if (status !== 'pending') claimPairing(state, pairing);
    if (status === 'completed') pairing.status = 'completed';
    if (status === 'expired') Object.assign(pairing, { status: 'expired', device: null, approvalId: null, expiresAt: new Date(Date.now() - MIN).toISOString() });
    state.pairings = [pairing];
    return { id: pairing.id, url: pairing.url, expiresAt: pairing.expiresAt };
  });
}
