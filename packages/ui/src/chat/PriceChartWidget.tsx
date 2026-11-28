"use client";

import type { WidgetOf } from "@lune/agent/client";
import { TrendingDown, TrendingUp } from "lucide-react";
import { type PointerEvent, useId, useLayoutEffect, useRef, useState } from "react";
import { cn, formatPct, formatTime, formatUsd } from "./format";
import { Card, Pill } from "./primitives";
import { TokenWatermark } from "./TokenLogo";
import { useTickUp } from "./useTickUp";

type PriceChart = WidgetOf<"price_chart">;

const H = 132;
const PAD = { top: 22, bottom: 22, x: 6 };
const START: Record<PriceChart["range"], string> = { "1h": "1h ago", "24h": "24h ago", "7d": "7d ago", "30d": "30d ago" };
/** On arrival the line draws in (0.9s); the wash settles under it as it goes, the markers land once it's drawn. */
const WASH_IN = { animationDelay: "450ms" };
const MARKS_IN = { animationDelay: "800ms" };
const MARK = "origin-center transform-fill motion-safe:animate-pop";

/** Width of the element, tracked so the SVG draws in real pixels (no stretched strokes). */
function useWidth<T extends HTMLElement>(fallback: number) {
  const ref = useRef<T>(null);
  const [width, setWidth] = useState(fallback);
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    const observer = new ResizeObserver(([entry]) => entry && setWidth(Math.round(entry.contentRect.width)));
    observer.observe(el);
    return () => observer.disconnect();
  }, []);
  return [ref, width] as const;
}

/** Hand-rolled area chart: 2px line, accent wash, high/low + end annotated, scrub to read any point. The price ticks up on arrival. */
export function PriceChartWidget({ widget: w }: { widget: PriceChart }) {
  const gradientId = useId();
  const [box, width] = useWidth<HTMLDivElement>(320);
  const [active, setActive] = useState<number | null>(null);
  const price = useTickUp(w.priceUsd);
  const pts = w.series;
  const first = pts[0];
  const last = pts.at(-1);
  if (!first || !last || pts.length < 2) return null;

  const prices = pts.map((p) => p.priceUsd);
  const min = Math.min(...prices);
  const max = Math.max(...prices);
  const iMin = prices.indexOf(min);
  const iMax = prices.indexOf(max);
  const t0 = first.t;
  const span = last.t - t0 || 1;
  const x = (t: number) => PAD.x + ((t - t0) / span) * (width - PAD.x * 2);
  const y = (v: number) => PAD.top + (1 - (v - min) / (max - min || 1)) * (H - PAD.top - PAD.bottom);
  const line = pts.map((p, i) => `${i ? "L" : "M"}${x(p.t).toFixed(1)},${y(p.priceUsd).toFixed(1)}`).join("");
  const area = `${line}L${x(last.t).toFixed(1)},${H}L${x(t0).toFixed(1)},${H}Z`;

  const shown = active === null ? undefined : pts[active];
  const down = w.changePct < 0;
  const Trend = down ? TrendingDown : TrendingUp;
  const at = (i: number) => formatTime(pts[i]?.t ?? t0);
  const summary = `${w.token.symbol} price over the last ${w.range}: from ${formatUsd(first.priceUsd)} to ${formatUsd(w.priceUsd)}, ${formatPct(w.changePct)}. High ${formatUsd(max)} at ${at(iMax)}, low ${formatUsd(min)} at ${at(iMin)}.`;

  const scrub = (e: PointerEvent<SVGSVGElement>) => {
    const rect = e.currentTarget.getBoundingClientRect();
    const t = t0 + ((e.clientX - rect.left - PAD.x) / (rect.width - PAD.x * 2)) * span;
    let best = 0;
    pts.forEach((p, i) => Math.abs(p.t - t) < Math.abs((pts[best]?.t ?? t0) - t) && (best = i));
    setActive(best);
  };

  const anchor = (px: number) => (px < width * 0.2 ? "start" : px > width * 0.8 ? "end" : "middle");
  const label = (i: number, above: boolean) => {
    const px = x(pts[i]?.t ?? t0);
    return (
      <text
        x={px}
        y={y(prices[i] ?? min) + (above ? -9 : 17)}
        textAnchor={anchor(px)}
        className="fill-muted font-mono text-[11px] tabular-nums motion-safe:animate-rise"
        style={MARKS_IN}
      >
        {formatUsd(prices[i] ?? min)}
      </text>
    );
  };

  return (
    <Card backdrop={w.token.icon && <TokenWatermark src={w.token.icon} />}>
      <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
        <p className="font-display text-[36px] leading-none tracking-[-0.01em] tabular-nums" aria-live={shown ? "polite" : "off"}>
          {formatUsd(shown ? shown.priceUsd : price)}
        </p>
        {shown ? (
          <span className="font-mono text-[12px] text-muted tabular-nums">{formatTime(shown.t)}</span>
        ) : (
          <Pill tone={down ? "danger" : "ok"}>
            <Trend aria-hidden />
            {formatPct(w.changePct)}
          </Pill>
        )}
      </div>
      <div ref={box} className="-mx-1 mt-3">
        <svg
          width={width}
          height={H}
          role="img"
          aria-label={summary}
          className="block touch-pan-y overflow-visible select-none"
          onPointerMove={scrub}
          onPointerDown={scrub}
          onPointerLeave={() => setActive(null)}
          onPointerCancel={() => setActive(null)}
        >
          <defs>
            <linearGradient id={gradientId} x1="0" x2="0" y1="0" y2="1">
              <stop offset="0%" stopColor="var(--color-accent)" stopOpacity="0.2" />
              <stop offset="100%" stopColor="var(--color-accent)" stopOpacity="0" />
            </linearGradient>
          </defs>
          {[max, min].map((v) => (
            <line key={v} x1={0} x2={width} y1={y(v)} y2={y(v)} stroke="var(--color-line)" strokeWidth={1} />
          ))}
          <path d={area} fill={`url(#${gradientId})`} className="motion-safe:animate-rise" style={WASH_IN} />
          <path
            d={line}
            pathLength={1}
            strokeDasharray={1}
            fill="none"
            stroke="var(--color-accent)"
            strokeWidth={2}
            strokeLinejoin="round"
            strokeLinecap="round"
            className="motion-safe:animate-draw"
          />
          {label(iMax, true)}
          {label(iMin, false)}
          <circle cx={x(pts[iMin]?.t ?? t0)} cy={y(min)} r={3.5} fill="var(--color-surface)" stroke="var(--color-accent)" strokeWidth={2} className={MARK} style={MARKS_IN} />
          {/* Hidden, not unmounted, while scrubbing: remounting would replay its entrance. */}
          <circle
            cx={x(last.t)}
            cy={y(w.priceUsd)}
            r={5}
            fill="var(--color-accent)"
            stroke="var(--color-surface)"
            strokeWidth={2}
            className={cn(MARK, shown && "invisible")}
            style={MARKS_IN}
          />
          {shown && (
            <g pointerEvents="none">
              <line x1={x(shown.t)} x2={x(shown.t)} y1={PAD.top - 8} y2={H} stroke="var(--color-muted)" strokeWidth={1} />
              <circle cx={x(shown.t)} cy={y(shown.priceUsd)} r={5} fill="var(--color-accent)" stroke="var(--color-surface)" strokeWidth={2} />
            </g>
          )}
        </svg>
      </div>
      <div aria-hidden className="mt-1.5 flex justify-between font-mono text-[11px] text-muted">
        <span>{START[w.range]}</span>
        <span>now</span>
      </div>
    </Card>
  );
}
