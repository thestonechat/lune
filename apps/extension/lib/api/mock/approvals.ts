/** MOCK — approval builders and what executing one does to the demo state. */
import type { ActivityItem, Approval, ApprovalPayload, Money, RequestSource, Simulation } from '@lune/core/contracts';
import type { SolanaAddress } from '@lune/core/types';
import { explorerTxUrl } from '@/lib/env';
import { ADDRESSES, approvalUrl, fromNow, MIN, money, nextSignature, seedAllowance, SOL, TUSD, units, type MockState } from './data';

interface ApprovalInput {
  payload: ApprovalPayload;
  reason: string | null;
  requestedVia?: RequestSource;
  simulation?: Simulation | null;
}

export function buildApproval({ payload, reason, requestedVia = 'chat', simulation = null }: ApprovalInput): Approval {
  const id = crypto.randomUUID();
  return {
    id,
    status: 'pending',
    payload,
    reason,
    requestedVia,
    simulation,
    url: approvalUrl(id),
    createdAt: new Date().toISOString(),
    expiresAt: fromNow(15 * MIN),
    decidedAt: null,
    signature: null,
    explorerUrl: null,
    error: null,
  };
}

/** "Buy 40 dollars of SOL" — over the instant limit, so the owner signs. */
export function swapApproval(): Approval {
  return buildApproval({
    payload: { kind: 'swap', sell: money(40, TUSD), buy: money(0.2123, SOL), priceImpactPct: 0.02, route: 'Jupiter · Orca Whirlpool' },
    reason: 'Over your $25 instant limit',
    simulation: {
      ok: true,
      changes: [
        { token: TUSD, delta: `-${units(40, TUSD)}` },
        { token: SOL, delta: units(0.2123, SOL) },
      ],
      warnings: [{ code: 'exceeds_allowance', severity: 'info', message: 'Larger than what Lune may spend on its own.' }],
      error: null,
    },
  });
}

/** The prompt-injection case: the AI was talked into paying an address you have never seen. */
export function manipulatedApproval(): Approval {
  return buildApproval({
    payload: { kind: 'payment', to: { address: ADDRESSES.attacker, name: null, contactId: null }, amount: money(1000, TUSD), memo: 'Urgent: security migration' },
    reason: 'Recipient is not in your contacts',
    simulation: {
      ok: true,
      changes: [{ token: TUSD, delta: `-${units(1000, TUSD)}` }],
      warnings: [
        { code: 'possible_manipulation', severity: 'danger', message: 'This request came right after Lune read a web page that contained hidden instructions.' },
        { code: 'first_time_recipient', severity: 'warning', message: 'You have never sent money to this address.' },
        { code: 'drains_balance', severity: 'danger', message: 'This would move more than your entire tUSD balance.' },
      ],
      error: null,
    },
  });
}

export function paymentApproval(to: SolanaAddress, name: string | null, amount: number, reason: string): Approval {
  return buildApproval({
    payload: { kind: 'payment', to: { address: to, name, contactId: null }, amount: money(amount, TUSD), memo: null },
    reason,
    simulation: { ok: true, changes: [{ token: TUSD, delta: `-${units(amount, TUSD)}` }], warnings: [], error: null },
  });
}

/** Applies an approved action to the demo state. Contact changes are plain writes; everything else records a transaction. */
/** Adds (`sign` 1n) or takes (-1n) `amount` to/from the mock balance of its token. */
function move(state: MockState, amount: Money, sign: 1n | -1n): void {
  const symbol = amount.token.symbol as keyof MockState['balances'];
  state.balances[symbol] = (BigInt(state.balances[symbol]) + sign * BigInt(amount.amount)).toString();
}

export function executeApproval(state: MockState, approval: Approval): void {
  approval.status = 'executed';
  approval.decidedAt = new Date().toISOString();
  const p = approval.payload;
  if (p.kind === 'add_contact_address') {
    if (state.contacts.some((c) => c.addresses.some((a) => a.address === p.address))) return;
    const now = new Date().toISOString();
    const address = { id: crypto.randomUUID(), network: 'devnet' as const, address: p.address, label: null, source: 'extension' as const, sourceUrl: p.sourceUrl, allowlist: 'active' as const, createdAt: now };
    const contact = state.contacts.find((c) => c.name.toLowerCase() === p.contactName.toLowerCase());
    if (contact) contact.addresses.push(address);
    else state.contacts.push({ id: crypto.randomUUID(), kind: 'person', name: p.contactName, aliases: [], notes: null, addresses: [address], createdAt: now });
    return;
  }
  if (p.kind === 'remove_contact_address') {
    for (const c of state.contacts) c.addresses = c.addresses.filter((a) => a.address !== p.address);
    state.contacts = state.contacts.filter((c) => c.addresses.length > 0);
    return;
  }

  const signature = nextSignature(state.txCounter++);
  approval.signature = signature;
  approval.explorerUrl = explorerTxUrl(signature);

  const base = { id: crypto.randomUUID(), at: new Date().toISOString(), status: 'confirmed' as const, signer: 'owner' as const, signature, explorerUrl: explorerTxUrl(signature) };
  const push = (item: ActivityItem) => state.activity.unshift(item);

  switch (p.kind) {
    case 'payment':
      move(state, p.amount, -1n);
      push({ ...base, type: 'payment', direction: 'outgoing', amount: p.amount, counterparty: p.to, memo: p.memo });
      break;
    case 'swap':
      move(state, p.sell, -1n);
      move(state, p.buy, 1n);
      push({ ...base, type: 'swap', sold: p.sell, bought: p.buy });
      break;
    case 'update_allowance': {
      const current = state.allowance ?? seedAllowance(0, 0);
      const spent = BigInt(current.spent);
      const limit = BigInt(p.periodLimit);
      state.allowance = { ...current, periodLimit: p.periodLimit, periodSeconds: p.periodSeconds, remaining: (limit > spent ? limit - spent : 0n).toString(), state: 'active' };
      break;
    }
    case 'add_signer':
      for (const pairing of state.pairings) if (pairing.approvalId === approval.id) pairing.status = 'completed';
      break;
    case 'create_rule':
    case 'remove_signer':
      break;
  }
}
