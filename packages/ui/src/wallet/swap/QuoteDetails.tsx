import { ArrowLeftRight, ChevronDown, Route, TriangleAlert } from "lucide-react";
import { useState, type ReactNode } from "react";
import { cn, formatMoney } from "../../chat/format";
import { useTickNumber } from "../hooks";
import { Shimmer } from "../primitives";
import type { SwapQuote } from "../types";
import { formatBps, formatImpact, formatRate, impactTone, quoteRate } from "./quoteMath";

const TONE = { ok: "text-ink", warn: "text-warn", danger: "text-danger" } as const;

/** "1 SOL ≈ 186.40 tUSD": tap to see it the other way round. The number ticks when a new quote lands. */
export function RateLine({ quote, className }: { quote: SwapQuote; className?: string }) {
  const [inverted, setInverted] = useState(false);
  const { base, counter, rate } = quoteRate(quote, inverted);
  const shown = useTickNumber(rate);
  return (
    <button
      type="button"
      onClick={() => setInverted((v) => !v)}
      title="Show the rate the other way round"
      className={cn("group inline-flex min-w-0 items-center gap-1.5 rounded-lg tabular-nums transition-colors hover:text-ink", className)}
    >
      <span className="truncate">
        1 {base.symbol} ≈ {formatRate(shown, counter.symbol)} {counter.symbol}
      </span>
      <ArrowLeftRight aria-hidden className="size-3.5 shrink-0 opacity-60 transition-transform duration-300 group-active:rotate-180" />
    </button>
  );
}

/** The quote's terms as label/value rows, shared by the form's details and the review sheet. */
export function QuoteTerms({ quote, rate = false, route = true, compact = false }: { quote: SwapQuote; rate?: boolean; route?: boolean; compact?: boolean }) {
  const tone = impactTone(quote.priceImpactPct);
  const minDiffers = quote.minReceived.amount !== quote.buy.amount;
  return (
    <dl className={cn("grid grid-cols-[auto_minmax(0,1fr)] gap-x-4", compact ? "gap-y-1.5" : "gap-y-2.5")}>
      {rate && <Term label="Rate" value={<RateLine quote={quote} className="ml-auto" />} />}
      {minDiffers && <Term label="Min received" value={formatMoney(quote.minReceived)} />}
      <Term label="Price impact" value={<span className={TONE[tone]}>{formatImpact(quote.priceImpactPct)}</span>} />
      <Term label="Lune fee" value={`${formatBps(quote.feeBps)} · ${formatMoney(quote.fee)}`} />
      <Term label="Network fee" value="Covered by Lune" />
      {route && (
        <Term
          label="Route"
          value={
            <span className="inline-flex max-w-full items-center gap-1.5 text-muted">
              <Route aria-hidden className="size-3.5 shrink-0" />
              <span className="truncate">{quote.route}</span>
            </span>
          }
        />
      )}
    </dl>
  );
}

function Term({ label, value }: { label: string; value: ReactNode }) {
  return (
    <>
      <dt className="text-muted">{label}</dt>
      <dd className="min-w-0 truncate text-right tabular-nums">{value}</dd>
    </>
  );
}

/**
 * Under the cards: the rate and the refresh ring on one line, the rest of the terms one tap away. A high price impact
 * is never hidden. `missing` replaces it all with one plain sentence (no route for this pair).
 */
export function QuoteDetails({
  quote,
  loading,
  missing,
  ring,
  compact = false,
}: {
  quote: SwapQuote | undefined;
  loading: boolean;
  missing: string | null;
  ring: ReactNode;
  compact?: boolean;
}) {
  const [open, setOpen] = useState(false);
  const text = compact ? "text-[12px]" : "text-[13px]";
  if (missing) {
    return (
      <p role="status" className={cn("flex items-center justify-center gap-2 px-1 py-2 text-muted motion-safe:animate-wallet-rise", text)}>
        <TriangleAlert aria-hidden className="size-4 text-warn" />
        {missing}
      </p>
    );
  }
  if (!quote) {
    if (!loading) return null;
    return (
      <div aria-hidden className="flex items-center justify-between px-1 py-2">
        <Shimmer className="h-4 w-40" />
        <Shimmer className="h-4 w-12" />
      </div>
    );
  }
  const highImpact = impactTone(quote.priceImpactPct) !== "ok";
  return (
    <div className={cn("px-1 text-muted motion-safe:animate-wallet-rise", text)}>
      <div className="flex min-h-9 items-center gap-2">
        <RateLine quote={quote} className="mr-auto" />
        {ring}
        <button
          type="button"
          onClick={() => setOpen((v) => !v)}
          aria-expanded={open}
          aria-label={open ? "Hide details" : "Show details"}
          className="-mr-1.5 inline-flex size-8 items-center justify-center rounded-full transition-colors hover:bg-surface-2 hover:text-ink"
        >
          <ChevronDown aria-hidden className={cn("size-4 transition-transform duration-300", open && "rotate-180")} />
        </button>
      </div>
      {highImpact && !open && (
        <p className={cn("flex items-center gap-1.5", TONE[impactTone(quote.priceImpactPct)])}>
          <TriangleAlert aria-hidden className="size-3.5" />
          Price impact {formatImpact(quote.priceImpactPct)}
        </p>
      )}
      <div className={cn("grid transition-[grid-template-rows,opacity] duration-300 ease-out", open ? "grid-rows-[1fr] opacity-100" : "grid-rows-[0fr] opacity-0")}>
        <div className="overflow-hidden">
          <div className="mt-1 mb-1 rounded-2xl border border-line bg-surface px-3.5 py-3 text-ink">
            <QuoteTerms quote={quote} />
          </div>
        </div>
      </div>
    </div>
  );
}

/** Seconds until the quote refreshes, as a ring that empties. Tap to refresh now; it spins while a new quote loads. */
export function CountdownRing({ secondsLeft, totalSeconds, refreshing, onRefresh }: { secondsLeft: number | null; totalSeconds: number; refreshing: boolean; onRefresh: () => void }) {
  const left = secondsLeft ?? 0;
  const remaining = totalSeconds > 0 ? Math.min(1, left / totalSeconds) : 0;
  return (
    <button
      type="button"
      onClick={onRefresh}
      disabled={refreshing}
      aria-label={refreshing ? "Getting a new price" : `New price in ${left} seconds. Refresh now`}
      className="inline-flex h-8 shrink-0 items-center gap-1.5 rounded-full px-2 font-mono text-[11px] tabular-nums transition-colors hover:bg-surface-2 hover:text-ink"
    >
      <svg viewBox="0 0 20 20" className={cn("size-4 -rotate-90", refreshing && "motion-safe:animate-spin")} aria-hidden>
        <circle cx="10" cy="10" r="7.5" fill="none" stroke="var(--color-line)" strokeWidth="2.5" />
        <circle
          cx="10"
          cy="10"
          r="7.5"
          fill="none"
          stroke="var(--color-accent)"
          strokeWidth="2.5"
          strokeLinecap="round"
          pathLength={1}
          strokeDasharray={refreshing ? "0.3 0.7" : "1"}
          strokeDashoffset={refreshing ? 0 : 1 - remaining}
          className="transition-[stroke-dashoffset] duration-1000 ease-linear"
        />
      </svg>
      {!refreshing && <span aria-hidden>{left}s</span>}
    </button>
  );
}
