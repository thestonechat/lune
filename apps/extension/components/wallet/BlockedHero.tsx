import { ExternalLink, ShieldAlert } from 'lucide-react';
import { buttonClass } from '@/components/ui/Button';
import { Card } from '@lune/ui/chat';
import { blockedSummary, type BlockedItem } from './activityMeta';
import { formatDateTime } from './displayFormat';

/** A blocked attempt's whole story (PWA's blocked detail): one hero card + the explorer link when a transaction exists. */
export function BlockedHero({ item }: { item: BlockedItem }) {
  return (
    <div className="grid gap-2.5">
      <Card glow="danger" className="border-danger/40 bg-danger/8 text-center">
        <span aria-hidden className="mx-auto flex size-11 items-center justify-center rounded-full bg-danger/18 text-danger [&_svg]:size-[22px]">
          <ShieldAlert strokeWidth={2.2} />
        </span>
        <p className="mt-3 font-display text-[26px] leading-[1.05] tracking-[-0.01em] text-balance">{item.blockedBy === 'chain' ? 'Transaction rejected' : 'Transaction blocked'}</p>
        <p className="mt-2 text-[14px] leading-snug text-pretty [overflow-wrap:anywhere]">{blockedSummary(item)}</p>
        <p className="mt-2 text-[12px] text-muted">
          {item.injectionSuspected && <span className="block">A web page tricked Lune into this.</span>}
          {formatDateTime(item.at)}
        </p>
      </Card>
      {item.explorerUrl && (
        <a href={item.explorerUrl} target="_blank" rel="noreferrer noopener" className={buttonClass({ variant: 'secondary', block: true })}>
          View on Solana Explorer
          <ExternalLink aria-hidden className="size-4 shrink-0" />
        </a>
      )}
    </div>
  );
}
