"use client";

import type { WidgetOf } from "@lune/agent/client";
import { TrendingDown, TrendingUp } from "lucide-react";
import { useMemo, useState } from "react";
import { formatMoment, formatPct, formatPrice } from "./format";
import { type ChartPoint, PriceChart } from "./PriceChart";
import { Card, Pill } from "./primitives";
import { TokenWatermark } from "./TokenLogo";
import { useTickUp } from "./useTickUp";

type PriceChartData = WidgetOf<"price_chart">;

const START: Record<PriceChartData["range"], string> = { "1h": "1h ago", "24h": "24h ago", "7d": "7d ago", "30d": "30d ago" };

/** The agent's price card: the shared chart with its high and low annotated, scrub to read any point. The price ticks up on arrival. */
export function PriceChartWidget({ widget: w }: { widget: PriceChartData }) {
  const [shown, setShown] = useState<ChartPoint | null>(null);
  const price = useTickUp(w.priceUsd);
  const points = useMemo(() => w.series.map((p) => ({ t: p.t, price: p.priceUsd })), [w.series]);
  const first = points[0];
  const last = points.at(-1);
  if (!first || !last || points.length < 2) return null;

  const span = last.t - first.t;
  const down = w.changePct < 0;
  const Trend = down ? TrendingDown : TrendingUp;
  const summary = `${w.token.symbol} price over the last ${w.range}: from ${formatPrice(first.price)} to ${formatPrice(w.priceUsd)}, ${formatPct(w.changePct)}. High ${formatPrice(w.highUsd)}, low ${formatPrice(w.lowUsd)}.`;

  return (
    <Card backdrop={w.token.icon && <TokenWatermark src={w.token.icon} />}>
      <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
        <p className="font-display text-[36px] leading-none tracking-[-0.01em] tabular-nums" aria-live={shown ? "polite" : "off"}>
          {formatPrice(shown ? shown.price : price)}
        </p>
        {shown ? (
          <span className="font-mono text-[12px] text-muted tabular-nums">{formatMoment(shown.t, span)}</span>
        ) : (
          <Pill tone={down ? "danger" : "ok"}>
            <Trend aria-hidden />
            {formatPct(w.changePct)}
          </Pill>
        )}
      </div>
      <PriceChart points={points} label={summary} annotate onScrub={setShown} className="-mx-1 mt-3" />
      <div aria-hidden className="mt-1.5 flex justify-between font-mono text-[11px] text-muted">
        <span>{START[w.range]}</span>
        <span>now</span>
      </div>
    </Card>
  );
}
