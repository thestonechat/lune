"use client";

import type { HistoryRange } from "@lune/core/contracts";
import { buyPair, sellPair, TokenDetail, TokenTitle, TradeActions, type SwapPair } from "@lune/ui/wallet";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { SearchX } from "lucide-react";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { ButtonLink } from "@/components/ui/button";
import { EmptyState } from "@/components/ui/empty-state";
import { Screen, ScreenHeader } from "@/components/ui/screen";
import { Skeleton } from "@/components/ui/skeleton";
import { usePrefetchHistory, useTokenHistory } from "@/hooks/use-market";
import { useRouteParam } from "@/hooks/use-route-param";
import { useWalletOverview } from "@/hooks/use-wallet";
import { swapQueries } from "@/lib/queries";

function TokenScreenSkeleton() {
  return (
    <Screen tabbed={false}>
      <ScreenHeader title={<Skeleton className="h-7 w-32" />} back="/" inline />
      <div aria-busy="true" aria-label="Loading" className="space-y-4">
        <Skeleton className="h-14 w-48" />
        <Skeleton className="h-5 w-40" />
        <Skeleton className="h-[248px] rounded-xl" />
      </div>
    </Screen>
  );
}

/** One token: live price, its chart and what the wallet holds; Buy / Sell open the swap form on that pair. */
export function TokenScreen() {
  const mint = useRouteParam("mint");
  const router = useRouter();
  const qc = useQueryClient();
  const [range, setRange] = useState<HistoryRange>("1d");
  const wallet = useWalletOverview();
  const holdings = wallet.data?.portfolio.holdings ?? [];
  const held = holdings.find((h) => h.token.mint === mint);
  // Sold out while here, or opened from a link: the swap list still knows the token (at a zero balance).
  const listed = useQuery({ ...swapQueries.tokens(), enabled: !!wallet.data && !held, select: (tokens) => tokens.find((t) => t.token.mint === mint) });
  const holding = held ?? listed.data;
  const history = useTokenHistory(mint, range);
  const prefetchRange = usePrefetchHistory(mint);

  if (!holding) {
    if (wallet.isPending || listed.fetchStatus === "fetching") return <TokenScreenSkeleton />;
    return (
      <Screen tabbed={false}>
        <ScreenHeader title="" back="/" inline />
        <EmptyState icon={SearchX} title="We can't find this token" action={<ButtonLink href="/" variant="secondary" block>Home</ButtonLink>} />
      </Screen>
    );
  }

  const buy = buyPair(holdings, mint);
  const trade = (pair: SwapPair | null) => pair && router.push(`/swap?${new URLSearchParams({ from: pair.sell ?? "", to: pair.buy ?? "" })}`);
  const warmSwap = () => {
    router.prefetch("/swap");
    void qc.prefetchQuery(swapQueries.tokens());
  };

  return (
    <Screen tabbed={false} className="flex min-h-dvh flex-col">
      <ScreenHeader title={<TokenTitle holding={holding} />} back="/" inline />
      <TokenDetail
        holding={holding}
        history={history.data}
        range={range}
        onRange={setRange}
        onRangeIntent={prefetchRange}
        pending={history.isPlaceholderData}
        failed={history.isError && !history.data}
      />
      <TradeActions
        className="mt-auto pt-6 pb-2"
        onBuy={() => trade(buy)}
        onSell={() => trade(sellPair(holdings, mint))}
        canBuy={!!buy}
        canSell={BigInt(holding.amount) > 0n}
        onIntent={warmSwap}
      />
    </Screen>
  );
}
