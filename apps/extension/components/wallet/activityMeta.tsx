import type { ActivityItem, Counterparty } from '@lune/core/contracts';
import { ArrowDownLeft, ArrowLeftRight, ArrowUpRight, Repeat, ShieldAlert } from 'lucide-react';
import type { ReactNode } from 'react';
import { formatDelta, formatMoney, shortAddress } from '@/lib/format';
import { swapSide } from './approvalMeta';

export interface ActivityView {
  icon: ReactNode;
  /** Classes for the round icon tile. */
  tile: string;
  title: string;
  subtitle: string | null;
  /** Right-hand amount (blocked attempts carry theirs in the subtitle — nothing moved). */
  amount: { text: string; className: string } | null;
}

export const counterpartyName = (party: Counterparty | null) => (party ? (party.name ?? shortAddress(party.address)) : 'an unknown address');

export type BlockedItem = Extract<ActivityItem, { type: 'blocked' }>;

const BLOCK_REASON: Record<BlockedItem['reason'], string> = {
  destination_not_allowed: " because that address isn't in your contacts",
  limit_exceeded: " because it's over your daily limit",
  other: '',
};

/** The blocked detail's one sentence: "Failed to send 1,000 tUSD to 7w9w…gTA6 because that address isn't in your contacts." */
export function blockedSummary(item: BlockedItem): string {
  const what = item.amount ? formatMoney(item.amount) : 'money';
  const to = item.counterparty ? ` to ${counterpartyName(item.counterparty)}` : '';
  return `Failed to send ${what}${to}${BLOCK_REASON[item.reason]}.`;
}

const BLOCKED_TITLE: Record<BlockedItem['reason'], string> = {
  limit_exceeded: 'Over the daily limit',
  destination_not_allowed: 'Unknown recipient',
  other: 'Blocked transfer',
};

/** Plain-words presentation of one feed item (same copy as the PWA). The row and the details both read from this. */
export function describeActivity(item: ActivityItem, base?: string | null): ActivityView {
  const byLune = item.signer === 'ai_agent';
  switch (item.type) {
    case 'payment': {
      const incoming = item.direction === 'incoming';
      return {
        icon: incoming ? <ArrowDownLeft /> : <ArrowUpRight />,
        tile: incoming ? 'bg-ok/12 text-ok' : 'bg-accent-soft text-accent',
        title: counterpartyName(item.counterparty),
        subtitle: incoming ? (item.memo ?? 'Received') : [item.memo, byLune ? 'sent by Lune' : 'you approved'].filter(Boolean).join(' · '),
        amount: { text: `${incoming ? '+' : '−'}${formatMoney(item.amount)}`, className: incoming ? 'text-ok' : 'text-ink' },
      };
    }
    case 'swap':
      return {
        icon: <ArrowLeftRight />,
        tile: 'bg-accent-soft text-accent',
        title: {
          buy: `Bought ${formatMoney(item.bought)}`,
          sell: `Sold ${formatMoney(item.sold)}`,
          swap: `Swapped ${formatMoney(item.sold)} for ${formatMoney(item.bought)}`,
        }[swapSide(item.sold, item.bought, base)],
        subtitle: 'Swap',
        amount: { text: formatMoney(item.bought, { signed: true }), className: 'text-ok' },
      };
    case 'rule_run': {
      const gained = item.changes.find((c) => !c.delta.startsWith('-'));
      return {
        icon: <Repeat />,
        tile: 'bg-accent-soft text-accent',
        title: item.summary,
        subtitle: `Rule “${item.rule.name}”`,
        amount: gained ? { text: formatDelta(gained), className: 'text-ok' } : null,
      };
    }
    case 'blocked':
      return {
        icon: <ShieldAlert />,
        tile: 'bg-danger/12 text-danger',
        title: BLOCKED_TITLE[item.reason],
        subtitle: [item.amount && formatMoney(item.amount), item.blockedBy === 'chain' ? 'rejected on-chain' : 'blocked by Lune'].filter(Boolean).join(' · '),
        amount: null,
      };
  }
}

export const SIGNER_LABEL: Record<ActivityItem['signer'], string> = {
  ai_agent: 'Lune, within its daily limit',
  owner: 'You, with your password',
  server: 'Lune',
  external: 'The sender',
};

