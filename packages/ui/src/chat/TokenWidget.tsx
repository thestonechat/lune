"use client";

import type { WidgetOf } from "@lune/agent/client";
import { TriangleAlert } from "lucide-react";
import { formatCompact, formatCompactUsd, formatPct, formatPrice } from "./format";
import { Card, Pill, stagger } from "./primitives";
import { TokenIcon } from "./TokenLogo";
import { useTickUp } from "./useTickUp";

/** Token snapshot + on-chain safety facts. Plain statements, never advice. Only an unverified token gets a pill. */
export function TokenWidget({ widget: w }: { widget: WidgetOf<"token"> }) {
  const price = useTickUp(w.priceUsd);
  const stats = [
    { label: "Market cap", value: w.marketCapUsd, format: formatCompactUsd },
    { label: "24h volume", value: w.volume24hUsd, format: formatCompactUsd },
    { label: "Liquidity", value: w.liquidityUsd, format: formatCompactUsd },
    { label: "Holders", value: w.holders, format: formatCompact },
  ].filter((stat): stat is typeof stat & { value: number } => stat.value !== null);
  const sameName = w.token.name.toLowerCase() === w.token.symbol.toLowerCase();
  return (
    <Card>
      <div className="flex items-center gap-2.5">
        <TokenIcon src={w.token.icon} symbol={w.token.symbol} />
        <p className="min-w-0 flex-1 truncate text-[15px] font-medium">
          {w.token.name}
          {!sameName && <span className="ml-1.5 font-mono text-[12px] font-normal text-muted">{w.token.symbol}</span>}
        </p>
        {!w.verified && (
          <Pill tone="warn">
            <TriangleAlert aria-hidden />
            Not verified
          </Pill>
        )}
      </div>
      <div className="mt-3 flex flex-wrap items-center gap-x-3 gap-y-1">
        <span className="font-display text-[36px] leading-none tracking-[-0.01em] tabular-nums">{formatPrice(price)}</span>
        {w.change24hPct !== null && <Pill tone={w.change24hPct >= 0 ? "ok" : "danger"}>{formatPct(w.change24hPct)} 24h</Pill>}
      </div>
      {stats.length > 0 && (
        <dl className="mt-3 grid grid-cols-2 gap-2">
          {stats.map((stat, i) => (
            <div key={stat.label} className="rounded-xl bg-surface-2 p-2.5 motion-safe:animate-rise" style={stagger(i)}>
              <dt className="text-[12px] text-muted">{stat.label}</dt>
              <dd className="mt-0.5 font-mono text-[14px] font-medium tabular-nums">{stat.format(stat.value)}</dd>
            </div>
          ))}
        </dl>
      )}
      {w.notes.length > 0 && (
        <ul className="mt-3 space-y-1.5">
          {w.notes.map((note) => (
            <li key={note} className="flex gap-2.5 text-[14px] leading-snug">
              <span aria-hidden className="mt-[7px] size-1.5 shrink-0 rounded-full bg-accent" />
              {note}
            </li>
          ))}
        </ul>
      )}
    </Card>
  );
}
