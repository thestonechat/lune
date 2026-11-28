import type { BalanceChange } from '@lune/core/contracts';
import { cn } from '@/components/ui/cn';
import { formatDelta } from '@/lib/format';

/** Simulated balance deltas ("−40 tUSD", "+0.2123 SOL") — what will actually happen, not what the AI claims. Sign + label + color. */
export function BalanceChangeList({ changes, className }: { changes: BalanceChange[]; className?: string }) {
  if (!changes.length) return <p className={cn('text-[13px] text-muted', className)}>No balance changes.</p>;
  return (
    <ul className={cn('divide-y divide-line', className)} aria-label="Simulated balance changes">
      {changes.map((change) => {
        const out = change.delta.startsWith('-');
        return (
          <li key={change.token.mint} className="flex items-baseline justify-between gap-3 py-2.5 first:pt-0 last:pb-0">
            <span className="shrink-0 text-[13px] text-muted">{out ? 'You send' : 'You receive'}</span>
            <span className={cn('min-w-0 text-right font-mono text-[13px] font-medium tabular [overflow-wrap:anywhere]', out ? 'text-ink' : 'text-ok')}>{formatDelta(change)}</span>
          </li>
        );
      })}
    </ul>
  );
}
