import type { Approval, ApprovalKind, ApprovalPayload, ApprovalStatus, Money, RequestSource } from '@lune/core/contracts';
import { ArrowLeftRight, Gauge, Repeat, Send, Smartphone, UserMinus, UserPlus, type LucideIcon } from 'lucide-react';
import type { Tone } from '@/components/ui/Badge';
import { formatMoney } from '@/lib/format';
import { isManipulationSuspected } from './WarningList';

export const APPROVAL_ICON: Record<ApprovalKind, LucideIcon> = {
  payment: Send,
  swap: ArrowLeftRight,
  add_contact_address: UserPlus,
  remove_contact_address: UserMinus,
  create_rule: Repeat,
  update_allowance: Gauge,
  add_signer: Smartphone,
  remove_signer: Smartphone,
};

/** Label for the signing button in ApproveSheet. */
export const CONFIRM_LABEL: Record<ApprovalKind, string> = {
  payment: 'Approve & send',
  swap: 'Approve swap',
  add_contact_address: 'Approve & save',
  remove_contact_address: 'Approve & remove',
  create_rule: 'Approve rule',
  update_allowance: 'Approve limit',
  add_signer: 'Approve device',
  remove_signer: 'Approve removal',
};

/** Outcome word + tone for list rows ("Rejected · 2 hours ago"). */
export const APPROVAL_STATUS: Record<ApprovalStatus, { tone: Tone; label: string }> = {
  pending: { tone: 'warn', label: 'Needs your OK' },
  approved: { tone: 'accent', label: 'Confirming' },
  executed: { tone: 'ok', label: 'Approved' },
  rejected: { tone: 'neutral', label: 'Rejected' },
  expired: { tone: 'neutral', label: 'Expired' },
  failed: { tone: 'danger', label: 'Failed' },
};

/** A decided approval's outcome word; a rejection nobody here made says why instead ("The device withdrew its request"). */
export function approvalStatusLabel(approval: Approval): string {
  return approval.status === 'rejected' && approval.error ? approval.error.replace(/\.$/, '') : APPROVAL_STATUS[approval.status].label;
}

export const REQUESTED_VIA: Record<RequestSource, string> = {
  chat: 'Chat with Lune',
  siri: 'Siri',
  extension: 'This browser',
  web: 'Lune app',
  merchant: 'A merchant checkout',
  system: 'Lune',
};

/** Contact changes are owner-confirmed writes to Lune's contacts — no transaction, nothing to wait for on-chain. */
export const isContactChange = (payload: ApprovalPayload) => payload.kind === 'add_contact_address' || payload.kind === 'remove_contact_address';

/** Kinds that move money — "nothing was sent" vs "nothing changed". */
export const movesFunds = (payload: ApprovalPayload) => payload.kind === 'payment' || payload.kind === 'swap';

/** Short plain-words title, amount kept apart: "Pay Nika", "Buy SOL", "Change agent's daily limit". */
export function approvalTitle(payload: ApprovalPayload): string {
  switch (payload.kind) {
    case 'payment':
      return payload.to.name ? `Pay ${payload.to.name}` : 'Send to a new address';
    case 'swap':
      return `Buy ${payload.buy.token.symbol}`;
    case 'add_contact_address':
      return `Save ${payload.contactName}`;
    case 'remove_contact_address':
      return `Remove ${payload.contactName}`;
    case 'create_rule':
      return `New rule: ${payload.name}`;
    case 'update_allowance':
      return "Change agent's daily limit";
    case 'add_signer':
      return `Add ${payload.label}`;
    case 'remove_signer':
      return `Remove ${payload.label ?? 'device'}`;
  }
}

/** The headline amount, when the request is about money: sent, sold, spent per rule run, or the new daily limit. */
export function approvalAmount(payload: ApprovalPayload): Money | null {
  switch (payload.kind) {
    case 'payment':
      return payload.amount;
    case 'swap':
      return payload.sell;
    case 'create_rule':
      if (payload.params.kind === 'brief') return null;
      return payload.params.kind === 'recurring_pay' ? payload.params.amount : payload.params.spend;
    case 'update_allowance':
      return { token: payload.token, amount: payload.periodLimit };
    default:
      return null;
  }
}

/** Title plus amount on one line: "Pay Nika · 40 tUSD". */
export function approvalLine(payload: ApprovalPayload): string {
  const amount = approvalAmount(payload);
  return amount ? `${approvalTitle(payload)} · ${formatMoney(amount)}` : approvalTitle(payload);
}

export const approvalSuspicious = (approval: Approval) => isManipulationSuspected(approval.simulation?.warnings);

/** Any danger-level warning: rejecting becomes the primary action. */
export const approvalRisky = (approval: Approval) => !!approval.simulation?.warnings.some((w) => w.severity === 'danger');
