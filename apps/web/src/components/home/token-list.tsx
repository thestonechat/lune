"use client";

import type { Holding } from "@lune/core/contracts";
import { TokenAvatar } from "@lune/ui/wallet";
import { useBaseMint } from "@/hooks/use-allowance";
import { useWalletOverview } from "@/hooks/use-wallet";
import { formatMoney, formatPct, formatUsd } from "@/lib/format";
import { SectionTitle } from "@/components/ui/card";
import { cn } from "@/components/ui/cn";
import { ListGroup, ListRow } from "@/components/ui/list";
import { Skeleton } from "@/components/ui/skeleton";
import { useEntrance } from "@/components/ui/stagger";

/** The main token (what the allowance counts in) first, then by USD value; unpriced last. */
const order = (base: string | null | undefined) => (a: Holding, b: Holding) =>
  Number(b.token.mint === base) - Number(a.token.mint === base) || (b.valueUsd ?? -1) - (a.valueUsd ?? -1);

const changeTone = (pct: number) => (pct > 0 ? "text-ok" : pct < 0 ? "text-danger" : "text-muted");

function TokenRow({ holding: h }: { holding: Holding }) {
  return (
    <ListRow
      href={`/token/${h.token.mint}`}
      chevron={false}
      leading={<TokenAvatar logoUrl={h.token.iconUrl ?? null} symbol={h.token.symbol} size="lg" />}
      title={h.token.name}
      subtitle={<span className="font-mono tabular-nums">{formatMoney(h)}</span>}
      trailing={
        h.valueUsd !== null && (
          <>
            <span className="block font-mono text-[15px] font-medium tabular-nums">{formatUsd(h.valueUsd)}</span>
            {h.change24hPct !== null && <span className={cn("mt-0.5 block font-mono text-[13px] tabular-nums", changeTone(h.change24hPct))}>{formatPct(h.change24hPct)}</span>}
          </>
        )
      }
    />
  );
}

/** Every token in the wallet, Phantom-style. A row opens the token's screen (chart, position, Buy / Sell), its data warmed on intent. */
export function TokenList() {
  const { data, isPending } = useWalletOverview();
  const base = useBaseMint();
  const holdings = [...(data?.portfolio.holdings ?? [])].sort(order(base));
  const entrance = useEntrance("tokens", holdings.length > 0);
  if (isPending) return <Skeleton className="h-40 rounded-card" />;
  if (!holdings.length) return null;
  return (
    <section>
      <SectionTitle>Tokens</SectionTitle>
      <ListGroup className={entrance}>
        {holdings.map((h) => (
          <TokenRow key={h.token.mint} holding={h} />
        ))}
      </ListGroup>
    </section>
  );
}
