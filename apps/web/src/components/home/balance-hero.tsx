"use client";

import { useWalletOverview } from "@/hooks/use-wallet";
import { formatPct } from "@/lib/format";
import { UsdHero } from "@/components/ui/amount";
import { Skeleton } from "@/components/ui/skeleton";
import { StatusPill } from "@/components/ui/status-pill";

export function BalanceHero() {
  const { data } = useWalletOverview();
  const p = data?.portfolio;
  return (
    <section aria-label="Total balance" className="py-6">
      {p ? (
        <div className="flex flex-wrap items-end gap-x-3 gap-y-2">
          <UsdHero value={p.totalUsd} />
          {p.change24hPct !== null && (
            <StatusPill tone={Math.round(p.change24hPct * 10) >= 0 ? "ok" : "danger"} className="mb-2">
              {formatPct(p.change24hPct)} today
            </StatusPill>
          )}
        </div>
      ) : (
        <Skeleton className="h-16 w-64" />
      )}
    </section>
  );
}
