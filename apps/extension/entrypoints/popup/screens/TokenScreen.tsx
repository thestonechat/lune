import type { HistoryRange } from '@lune/core/contracts';
import { buyPair, sellPair, TokenDetail, TokenTitle, TradeActions, type SwapPair } from '@lune/ui/wallet';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { SearchX } from 'lucide-react';
import { useState } from 'react';
import { EmptyState } from '@/components/ui/EmptyState';
import { ScreenHeader } from '@/components/ui/ScreenHeader';
import { Skeleton } from '@/components/ui/Skeleton';
import { api } from '@/lib/api/client';
import { queries } from '@/lib/queries';
import { useRouter } from '../router';

/** One token: live price, its chart and what the wallet holds; Buy / Sell open the swap form on that pair. */
export function TokenScreen({ mint }: { mint: string }) {
  const back = useRouter((s) => s.back);
  const push = useRouter((s) => s.push);
  const qc = useQueryClient();
  const [range, setRange] = useState<HistoryRange>('1d');
  const wallet = useQuery(queries.wallet(api));
  const holdings = wallet.data?.portfolio.holdings ?? [];
  const held = holdings.find((h) => h.token.mint === mint);
  // Sold out while here: the swap list still knows the token (at a zero balance).
  const listed = useQuery({ ...queries.swapTokens(api), enabled: !!wallet.data && !held, select: (tokens) => tokens.find((t) => t.token.mint === mint) });
  const holding = held ?? listed.data;
  const history = useQuery({
    ...queries.tokenHistory(api, mint, range),
    // Switching ranges keeps the previous chart (dimmed) until the next one lands.
    placeholderData: (previous, query) => (query?.queryKey[2] === mint ? previous : undefined),
  });

  if (!holding) {
    const loading = wallet.isPending || listed.fetchStatus === 'fetching';
    return (
      <>
        <ScreenHeader title={loading ? <Skeleton className="h-5 w-28" /> : ''} onBack={back} />
        <div className="px-4">
          {loading ? <Skeleton className="mt-2 h-[260px] w-full rounded-card" /> : <EmptyState icon={<SearchX />} title="We can't find this token" />}
        </div>
      </>
    );
  }

  const buy = buyPair(holdings, mint);
  const trade = (pair: SwapPair | null) => pair && push({ name: 'swap', pair });
  return (
    <>
      <ScreenHeader title={<TokenTitle holding={holding} compact />} onBack={back} />
      <div className="scrollbar-thin flex-1 overflow-y-auto px-4 pt-1 pb-4">
        <TokenDetail
          holding={holding}
          history={history.data}
          range={range}
          onRange={setRange}
          onRangeIntent={(next) => void qc.prefetchQuery(queries.tokenHistory(api, mint, next))}
          pending={history.isPlaceholderData}
          failed={history.isError && !history.data}
          compact
        />
      </div>
      <TradeActions
        className="shrink-0 border-t border-line px-4 pt-3 pb-4"
        onBuy={() => trade(buy)}
        onSell={() => trade(sellPair(holdings, mint))}
        canBuy={!!buy}
        canSell={BigInt(holding.amount) > 0n}
        onIntent={() => void qc.prefetchQuery(queries.swapTokens(api))}
        compact
      />
    </>
  );
}
