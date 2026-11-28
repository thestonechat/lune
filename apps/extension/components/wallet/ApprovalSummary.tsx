import type { ApprovalPayload } from '@lune/core/contracts';
import { Info } from 'lucide-react';
import type { ReactNode } from 'react';
import { cadence, describeRule } from '@/components/agent/describe';
import { AddressText } from '@/components/ui/AddressText';
import { cn } from '@/components/ui/cn';
import { ExternalLink } from '@/components/ui/ExternalLink';
import { formatMoney, formatPct, shortAddress } from '@/lib/format';
import { hostname } from './displayFormat';

/** Label/value row for a divided `<dl>`. `stacked` puts the value under the label — for addresses, memos, sentences. */
export function DetailRow({ label, children, stacked = false }: { label: ReactNode; children: ReactNode; stacked?: boolean }) {
  return (
    <div className={cn('py-3 first:pt-0 last:pb-0', stacked ? 'grid grid-cols-1 gap-1' : 'flex items-baseline justify-between gap-4')}>
      <dt className="shrink-0 text-muted">{label}</dt>
      <dd className={cn('min-w-0 break-words text-ink', !stacked && 'text-right')}>{children}</dd>
    </div>
  );
}

const Mono = ({ children }: { children: ReactNode }) => <span className="font-mono text-[13px] tabular [overflow-wrap:anywhere]">{children}</span>;

const Address = ({ address }: { address: string }) => (
  <DetailRow label="Address" stacked>
    <AddressText address={address} copyable />
  </DetailRow>
);

function Details({ payload }: { payload: ApprovalPayload }) {
  switch (payload.kind) {
    case 'payment':
      return (
        <>
          <DetailRow label="To">{payload.to.name ?? <span className="text-danger">Unknown address</span>}</DetailRow>
          <Address address={payload.to.address} />
          {payload.memo && (
            <DetailRow label="Memo" stacked>
              {payload.memo}
            </DetailRow>
          )}
        </>
      );
    case 'swap':
      return (
        <>
          <DetailRow label="You send">
            <Mono>{formatMoney(payload.sell)}</Mono>
          </DetailRow>
          <DetailRow label="You receive">
            <Mono>≈ {formatMoney(payload.buy)}</Mono>
          </DetailRow>
          <DetailRow label="Price impact">
            <Mono>{payload.priceImpactPct < 0.1 ? '< 0.1%' : formatPct(payload.priceImpactPct, { signed: false })}</Mono>
          </DetailRow>
          <DetailRow label="Route">{payload.route}</DetailRow>
        </>
      );
    case 'add_contact_address':
      return (
        <>
          <DetailRow label="Name">{payload.contactName}</DetailRow>
          <Address address={payload.address} />
          <DetailRow label="Source">{payload.sourceUrl ? <ExternalLink href={payload.sourceUrl}>{hostname(payload.sourceUrl)}</ExternalLink> : 'Added by you'}</DetailRow>
        </>
      );
    case 'remove_contact_address':
      return (
        <>
          <DetailRow label="Name">{payload.contactName}</DetailRow>
          <Address address={payload.address} />
        </>
      );
    case 'create_rule':
      return (
        <>
          <DetailRow label="Rule">{payload.name}</DetailRow>
          <DetailRow label="What it does" stacked>
            {describeRule(payload.params)}
          </DetailRow>
        </>
      );
    case 'update_allowance': {
      const limit = (amount: string) => formatMoney({ token: payload.token, amount });
      return (
        <>
          <DetailRow label="Now">
            <Mono>{payload.previousPeriodLimit === null ? 'None' : limit(payload.previousPeriodLimit)}</Mono>
          </DetailRow>
          <DetailRow label="New">
            <Mono>{limit(payload.periodLimit)}</Mono>
          </DetailRow>
          <DetailRow label="Resets">{cadence(payload.periodSeconds)}</DetailRow>
        </>
      );
    }
    case 'add_signer':
      return (
        <>
          <DetailRow label="Device">{payload.label}</DetailRow>
          <DetailRow label="Signs with">{payload.signerKind === 'owner_passkey' ? 'Passkey' : 'Browser key'}</DetailRow>
          <DetailRow label="Key">
            <Mono>{shortAddress(payload.publicKey, 6)}</Mono>
          </DetailRow>
        </>
      );
    case 'remove_signer':
      return <DetailRow label="Device">{payload.label ?? 'Unnamed device'}</DetailRow>;
  }
}

/** The one thing worth knowing beyond the facts, when there is one. */
function footnote(payload: ApprovalPayload): { icon: ReactNode; title?: string; body: string } | null {
  switch (payload.kind) {
    case 'add_contact_address':
      return { icon: <Info />, body: 'Lune can pay this address within its daily limit.' };
    case 'create_rule':
      return { icon: <Info />, title: "Runs on its own within the agent's daily limit", body: 'Pause or delete it any time.' };
    // add_signer from a device that asked by itself: the screen's danger hero + warning say it, once.
    default:
      return null;
  }
}

/** Kind-specific facts of an approval as divided label/value rows. Wrap in a Card. */
export function ApprovalSummary({ payload, className }: { payload: ApprovalPayload; className?: string }) {
  const note = footnote(payload);
  return (
    <div className={cn('text-[13px] leading-5', className)}>
      <dl className="divide-y divide-line">
        <Details payload={payload} />
      </dl>
      {note && (
        <p className="mt-3 flex items-start gap-2 border-t border-line pt-3 text-muted">
          <span aria-hidden className="mt-0.5 shrink-0 text-accent [&_svg]:size-4">
            {note.icon}
          </span>
          <span className="min-w-0">
            {note.title && <span className="block font-medium text-ink">{note.title}</span>}
            {note.body}
          </span>
        </p>
      )}
    </div>
  );
}
