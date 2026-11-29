import type { Holding, Portfolio } from '@lune/core/contracts';
import { MAIN_SYMBOL, TokenAvatar } from '@lune/ui/wallet';
import { useQueryClient } from '@tanstack/react-query';
import { TrendingDown, TrendingUp } from 'lucide-react';
import type { ReactNode } from 'react';
import { AmountDisplay } from '@/components/ui/AmountDisplay';
import { cn } from '@/components/ui/cn';
import { Skeleton } from '@/components/ui/Skeleton';
import { api } from '@/lib/api/client';
import { formatMoney, formatPct, formatUsd } from '@/lib/format';
import { queries } from '@/lib/queries';
import { useRouter } from '../../router';

function Change({ usd, pct }: { usd: number | null; pct: number | null }) {
  if (pct === null) return null;
  // A flat day (rounds to 0.0%) is neither up nor down: no color, no arrow, no "−<$0.01".
  if (Math.round(pct * 10) === 0) return <p className="mt-2 text-[13px] text-muted tabular">{formatPct(pct)} today</p>;
  const up = pct > 0;
  const Icon = up ? TrendingUp : TrendingDown;
  return (
    <p className={cn('mt-2 flex flex-wrap items-center gap-x-1.5 text-[13px] font-medium tabular', up ? 'text-ok' : 'text-danger')}>
      <Icon aria-hidden className="size-4" />
      <span className="sr-only">{up ? 'Up' : 'Down'}</span>
      {usd !== null && <span>{`${up ? '+' : '−'}${formatUsd(Math.abs(usd))}`}</span>}
      <span>({formatPct(pct)})</span>
      <span className="font-normal text-muted">today</span>
    </p>
  );
}

/** Opens the token's screen; its day chart is warmed on hover so it opens drawn. */
function HoldingRow({ holding }: { holding: Holding }) {
  const { token } = holding;
  const pct = holding.change24hPct;
  const push = useRouter((s) => s.push);
  const qc = useQueryClient();
  return (
    <li className="bg-surface">
      <button
        type="button"
        onClick={() => push({ name: 'token', id: token.mint })}
        onPointerEnter={() => void qc.prefetchQuery(queries.tokenHistory(api, token.mint, '1d'))}
        className="flex w-full min-w-0 items-center gap-3 px-3.5 py-2.5 text-left transition-[background-color,transform] duration-150 hover:bg-surface-2 active:scale-[0.985] motion-reduce:active:scale-100"
      >
        <TokenAvatar logoUrl={token.iconUrl ?? null} symbol={token.symbol} />
        <div className="min-w-0 flex-1">
          <p className="truncate text-sm font-medium">{token.name}</p>
          <p className="truncate font-mono text-[12px] text-muted tabular">{formatMoney(holding)}</p>
        </div>
        <div className="max-w-[45%] shrink-0 text-right">
          <p className="truncate font-mono text-[13px] font-medium tabular">{holding.valueUsd === null ? '—' : formatUsd(holding.valueUsd)}</p>
          {pct !== null && pct !== 0 && <p className={cn('text-[12px] tabular', pct > 0 ? 'text-ok' : 'text-danger')}>{formatPct(pct)}</p>}
        </div>
      </button>
    </li>
  );
}

/** The main token first, then by value. */
function byMainThenValue(a: Holding, b: Holding): number {
  if ((a.token.symbol === MAIN_SYMBOL) !== (b.token.symbol === MAIN_SYMBOL)) return a.token.symbol === MAIN_SYMBOL ? -1 : 1;
  return (b.valueUsd ?? 0) - (a.valueUsd ?? 0);
}

/** `actions` (Send · Swap · Receive) sits between the total and the holdings. */
export function BalanceSection({ portfolio, actions }: { portfolio: Portfolio | undefined; actions?: ReactNode }) {
  if (!portfolio) {
    return (
      <section aria-busy="true" aria-label="Balance" className="pt-2">
        <Skeleton className="h-12 w-48" />
        <Skeleton className="mt-3 h-4 w-36" />
        <Skeleton className="mt-5 h-[106px] w-full rounded-card" />
      </section>
    );
  }
  return (
    <section aria-label="Balance" className="pt-2">
      <div>
        <AmountDisplay usd={portfolio.totalUsd} />
      </div>
      <Change usd={portfolio.change24hUsd} pct={portfolio.change24hPct} />
      {actions && <div className="mt-5">{actions}</div>}
      <ul aria-label="Tokens" className="mt-4 grid grid-cols-1 gap-px overflow-hidden rounded-card border border-line bg-line">
        {portfolio.holdings.toSorted(byMainThenValue).map((h) => (
          <HoldingRow key={h.token.mint} holding={h} />
        ))}
      </ul>
    </section>
  );
}
