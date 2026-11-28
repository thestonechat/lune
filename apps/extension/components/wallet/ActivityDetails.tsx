import type { ActivityItem } from '@lune/core/contracts';
import type { ReactNode } from 'react';
import { AddressText } from '@/components/ui/AddressText';
import { ExternalLink } from '@/components/ui/ExternalLink';
import { shortAddress } from '@/lib/format';
import { SIGNER_LABEL } from './activityMeta';
import { formatDateTime } from './displayFormat';

function Row({ term, children }: { term: string; children: ReactNode }) {
  return (
    <div className="flex items-start justify-between gap-4 py-2.5">
      <dt className="shrink-0 text-muted">{term}</dt>
      <dd className="min-w-0 text-right text-ink [overflow-wrap:anywhere]">{children}</dd>
    </div>
  );
}

/** Expanded facts for a settled feed item (PWA detail rows). Blocked attempts get the BlockedHero instead. */
export function ActivityDetails({ item }: { item: Exclude<ActivityItem, { type: 'blocked' }> }) {
  const party = item.type === 'payment' ? item.counterparty : null;
  return (
    <dl className="divide-y divide-line rounded-xl border border-line bg-surface-2/50 px-3 text-[13px] leading-5">
      {party && (
        <Row term={item.type === 'payment' && item.direction === 'incoming' ? 'From' : 'To'}>
          {party.name && <span className="block">{party.name}</span>}
          <AddressText address={party.address} variant="short" copyable className="justify-end" />
        </Row>
      )}
      {item.type === 'payment' && item.memo && <Row term="Memo">{item.memo}</Row>}
      <Row term="Signed by">{SIGNER_LABEL[item.signer]}</Row>
      <Row term="When">{formatDateTime(item.at)}</Row>
      {item.signature && (
        <Row term="Transaction">
          {item.explorerUrl ? <ExternalLink href={item.explorerUrl}>{shortAddress(item.signature, 6)}</ExternalLink> : <span className="font-mono text-[12px] text-muted">{shortAddress(item.signature, 6)}</span>}
        </Row>
      )}
    </dl>
  );
}
