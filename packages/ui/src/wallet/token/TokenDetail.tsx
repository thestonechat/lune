"use client";

import type { HistoryRange, Holding, TokenHistory } from "@lune/core/contracts";
import { Minus, Plus, TrendingDown, TrendingUp } from "lucide-react";
import { useState } from "react";
import { cn, formatMoment, formatPrice, formatQuantity, formatUsd, toNumber } from "../../chat/format";
import { type ChartPoint, type ChartTone, PriceChart } from "../../chat/PriceChart";
import { useTickUp } from "../../chat/useTickUp";
import { ActionButton } from "../ActionRow";
import { Shimmer, TokenAvatar } from "../primitives";
import { RANGES, RangeTabs } from "./RangeTabs";

/** Under this, a move reads as flat (a dollar token): no green or red. */
const FLAT_PCT = 0.005;
const toneOf = (pct: number): ChartTone => (Math.abs(pct) < FLAT_PCT ? "accent" : pct > 0 ? "ok" : "danger");
const TEXT: Record<ChartTone, string> = { accent: "text-muted", ok: "text-ok", danger: "text-danger" };

/** "$242" + muted ".18"; prices under a dollar keep their significant digits whole ($0.0000231). */
function Price({ value }: { value: number }) {
  const text = formatPrice(value);
  const dot = value >= 1 ? text.lastIndexOf(".") : -1;
  if (dot < 0) return <>{text}</>;
  return (
    <>
      {text.slice(0, dot)}
      <span className="text-muted">{text.slice(dot)}</span>
    </>
  );
}

/** "+$3.12 (+1.3%)" with a real minus sign, so the direction never relies on color. */
function Change({ usd, pct, note, compact }: { usd: number; pct: number; note: string; compact: boolean }) {
  const tone = toneOf(pct);
  const Icon = pct < 0 ? TrendingDown : TrendingUp;
  const sign = pct < 0 ? "−" : "+";
  return (
    <p className={cn("flex flex-wrap items-center gap-x-1.5 font-medium tabular-nums transition-colors", compact ? "mt-2 text-[13px]" : "mt-2.5 text-[15px]", TEXT[tone])}>
      <Icon aria-hidden className="size-4 shrink-0" />
      <span>{`${sign}${formatUsd(Math.abs(usd))} (${sign}${Math.abs(pct).toFixed(2)}%)`}</span>
      <span className="font-normal text-muted">{note}</span>
    </p>
  );
}

/** The token's name with its logo, for the back-button row. */
export function TokenTitle({ holding, compact = false }: { holding: Holding; compact?: boolean }) {
  return (
    <span className="flex min-w-0 items-center gap-2">
      <TokenAvatar logoUrl={holding.token.iconUrl ?? null} symbol={holding.token.symbol} size="sm" />
      <span className={cn("truncate", compact && "text-[15px]")}>{holding.token.name}</span>
    </span>
  );
}

function Stat({ label, value, className }: { label: string; value: string; className?: string }) {
  return (
    <div className="min-w-0">
      <p className="text-[12px] text-muted">{label}</p>
      <p className={cn("mt-1 truncate font-mono text-[14px] font-medium tabular-nums", className)}>{value}</p>
    </div>
  );
}

/**
 * A token's screen, under the app's header: live price and its move, the chart (scrub to read any moment, the range
 * tabs morph it), and what the wallet holds. `history` is the selected range's (or the previous range's while
 * `pending`); before any arrives the price comes from the holding. The app places `TradeActions` and does the routing.
 */
export function TokenDetail({
  holding,
  history,
  range,
  onRange,
  onRangeIntent,
  pending = false,
  failed = false,
  compact = false,
}: {
  holding: Holding;
  history: TokenHistory | undefined;
  range: HistoryRange;
  onRange: (range: HistoryRange) => void;
  onRangeIntent?: (range: HistoryRange) => void;
  pending?: boolean;
  failed?: boolean;
  compact?: boolean;
}) {
  const [scrub, setScrub] = useState<ChartPoint | null>(null);
  const live = history?.priceUsd ?? holding.priceUsd;
  const ticking = useTickUp(live ?? 0);
  const shown = history?.range ?? range;
  // The day's move is the wallet's 24h change (as on Home); other ranges move from their first point.
  const rangePct = history ? (shown === "1d" && history.change24hPct !== null ? history.change24hPct : history.change) : holding.change24hPct;
  const first = history?.points[0];
  const span = history ? (history.points.at(-1)?.t ?? 0) - (first?.t ?? 0) : 0;
  const chartHeight = compact ? 148 : 248;

  const move =
    scrub && first
      ? { usd: scrub.price - first.price, pct: (scrub.price / first.price - 1) * 100, note: formatMoment(scrub.t, span) }
      : live !== null && rangePct !== null
        ? { usd: live - live / (1 + rangePct / 100), pct: rangePct, note: RANGES.find((r) => r.value === (history ? shown : "1d"))?.span ?? "" }
        : null;
  const value = holding.valueUsd;
  const today = value !== null && holding.change24hPct !== null ? value - value / (1 + holding.change24hPct / 100) : null;
  const summary = history && first ? `${holding.token.symbol} over the ${RANGES.find((r) => r.value === shown)?.span.toLowerCase()}: ${formatPrice(first.price)} to ${formatPrice(history.priceUsd)}, high ${formatPrice(history.high)}, low ${formatPrice(history.low)}.` : "";

  return (
    <>
      <section aria-label="Price">
        <p className={cn("font-display leading-none tracking-[-0.02em] tabular-nums", compact ? "text-[44px]" : "text-[56px]")} aria-live={scrub ? "polite" : "off"}>
          {live === null ? "—" : <Price value={scrub ? scrub.price : ticking} />}
        </p>
        {move && Number.isFinite(move.usd) && <Change {...move} compact={compact} />}
      </section>

      <div className={cn("-mx-1", compact ? "mt-3" : "mt-5")} style={{ minHeight: chartHeight }}>
        {history ? (
          <PriceChart points={history.points} label={summary} height={chartHeight} tone={toneOf(rangePct ?? 0)} live dimmed={pending} onScrub={setScrub} />
        ) : failed ? (
          <p className="flex items-center justify-center text-[13px] text-muted" style={{ height: chartHeight }}>
            No price history right now
          </p>
        ) : (
          <Shimmer className={cn("mx-1 rounded-xl opacity-60", compact ? "h-[148px]" : "h-[248px]")} />
        )}
      </div>
      <RangeTabs value={range} onChange={onRange} onIntent={onRangeIntent} compact={compact} className={compact ? "mt-2" : "mt-3"} />

      {BigInt(holding.amount) > 0n && (
        <section aria-label="Your position" className={cn("rounded-card border border-line bg-surface", compact ? "mt-4 p-3.5" : "mt-6 p-4")}>
          <h2 className={cn("font-medium", compact ? "text-[13px]" : "text-[15px]")}>Your position</h2>
          <div className={cn("grid grid-cols-[minmax(0,1.5fr)_minmax(0,1fr)_minmax(0,1fr)] gap-3", compact ? "mt-2.5" : "mt-3")}>
            <Stat label="Balance" value={`${formatQuantity(toNumber(holding.amount, holding.token.decimals), holding.token.symbol)} ${holding.token.symbol}`} />
            {value !== null && <Stat label="Value" value={formatUsd(value)} />}
            {today !== null && Number.isFinite(today) && (
              <Stat label="Today" value={`${today < 0 ? "−" : today > 0 ? "+" : ""}${formatUsd(Math.abs(today))}`} className={TEXT[toneOf(today)]} />
            )}
          </div>
        </section>
      )}
    </>
  );
}

/** Buy · Sell, wide like Home's actions; both open the swap form with this token on their side. */
export function TradeActions({
  onBuy,
  onSell,
  canBuy,
  canSell,
  onIntent,
  compact = false,
  className,
}: {
  onBuy: () => void;
  onSell: () => void;
  /** Something else to pay with. */
  canBuy: boolean;
  /** Something to sell. */
  canSell: boolean;
  onIntent?: () => void;
  compact?: boolean;
  className?: string;
}) {
  return (
    <nav aria-label="Trade" className={cn("grid grid-cols-2", compact ? "gap-2" : "gap-2.5", className)}>
      <ActionButton label="Buy" Icon={Plus} compact={compact} onClick={onBuy} disabled={!canBuy} onPointerEnter={onIntent} onTouchStart={onIntent} />
      <ActionButton label="Sell" Icon={Minus} compact={compact} onClick={onSell} disabled={!canSell} onPointerEnter={onIntent} onTouchStart={onIntent} />
    </nav>
  );
}
