"use client";

import { type PointerEvent, useId, useLayoutEffect, useMemo, useRef, useState } from "react";
import { cn, formatPrice } from "./format";

/** One sample: `t` = unix milliseconds. */
export interface ChartPoint {
  t: number;
  price: number;
}
export type ChartTone = "accent" | "ok" | "danger";

const COLOR: Record<ChartTone, string> = { accent: "var(--color-accent)", ok: "var(--color-ok)", danger: "var(--color-danger)" };
const PAD = { top: 22, bottom: 22, x: 6 };
/** Every series is drawn through this many samples, so one range can morph into another point by point. */
const SAMPLES = 180;
/** A near-flat series (a dollar token) stays near-flat instead of being stretched to fill the height. */
const MIN_SPAN = 0.005;
const MORPH_MS = 450;
/** On arrival the line draws in (0.9s); the wash settles under it as it goes, the markers land once it's drawn. */
const WASH_IN = { animationDelay: "450ms" };
const MARKS_IN = { animationDelay: "800ms" };
const MARK = "origin-center transform-fill motion-safe:animate-pop";
const TONE_EASE = "stroke 0.4s ease, fill 0.4s ease, stop-color 0.4s ease";

const easeOut = (t: number) => 1 - (1 - t) ** 3;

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

/** The price scale of a series: 0 = top of the plot, 1 = bottom. */
function scaleOf(points: readonly ChartPoint[]) {
  const prices = points.map((p) => p.price);
  const [min, max] = [Math.min(...prices), Math.max(...prices)];
  const mid = (min + max) / 2;
  const span = Math.max(max - min, Math.abs(mid) * MIN_SPAN) || 1;
  const bottom = mid - span / 2;
  return { min, max, at: (price: number) => 1 - (price - bottom) / span };
}

/** The series at SAMPLES evenly spaced moments (linear between candles), on its own scale. */
function resample(points: readonly ChartPoint[], at: (price: number) => number): number[] {
  const t0 = points[0]?.t ?? 0;
  const span = (points.at(-1)?.t ?? t0) - t0 || 1;
  let j = 0;
  return Array.from({ length: SAMPLES }, (_, i) => {
    const t = t0 + (i / (SAMPLES - 1)) * span;
    while (j < points.length - 2 && (points[j + 1]?.t ?? t) < t) j++;
    const [a, b] = [points[j], points[j + 1] ?? points[j]];
    if (!a || !b) return 0.5;
    const k = b.t === a.t ? 0 : Math.min(1, Math.max(0, (t - a.t) / (b.t - a.t)));
    return at(a.price + (b.price - a.price) * k);
  });
}

/** `target`, eased toward from whatever is on screen whenever it changes (a range switch morphs the line). */
function useMorph(target: number[]): number[] {
  const [shown, setShown] = useState(target);
  const current = useRef(target);
  useLayoutEffect(() => {
    const from = current.current;
    const show = (values: number[]) => {
      current.current = values;
      setShown(values);
    };
    if (from === target) return;
    if (from.length !== target.length || matchMedia("(prefers-reduced-motion: reduce)").matches) return show(target);
    const start = performance.now();
    let frame = requestAnimationFrame(function step(now) {
      const k = easeOut(Math.min(1, (now - start) / MORPH_MS));
      show(k === 1 ? target : target.map((v, i) => (from[i] ?? v) + (v - (from[i] ?? v)) * k));
      if (k < 1) frame = requestAnimationFrame(step);
    });
    return () => cancelAnimationFrame(frame);
  }, [target]);
  return shown;
}

/**
 * Hand-rolled area chart, shared by the chat's price card and a token's screen: 2px line over a soft wash, scrub to
 * read any point (`onScrub`), the end point marked (`live` = it breathes). A new series morphs out of the old one.
 * `annotate` labels the high and the low.
 */
export function PriceChart({
  points,
  label,
  height = 132,
  tone = "accent",
  annotate = false,
  live = false,
  dimmed = false,
  onScrub,
  className,
}: {
  points: readonly ChartPoint[];
  /** What the chart says, for screen readers. */
  label: string;
  height?: number;
  tone?: ChartTone;
  annotate?: boolean;
  live?: boolean;
  /** The next series is loading: this one stays, faded. */
  dimmed?: boolean;
  onScrub?: (point: ChartPoint | null) => void;
  className?: string;
}) {
  const gradientId = useId();
  const [box, width] = useWidth<HTMLDivElement>(320);
  const [active, setActive] = useState<number | null>(null);
  const scale = useMemo(() => scaleOf(points), [points]);
  const shape = useMorph(useMemo(() => resample(points, scale.at), [points, scale]));
  const first = points[0];
  const last = points.at(-1);
  if (!first || !last || points.length < 2) return null;

  const color = COLOR[tone];
  const H = height;
  const t0 = first.t;
  const span = last.t - t0 || 1;
  const plotY = (v: number) => PAD.top + v * (H - PAD.top - PAD.bottom);
  const x = (t: number) => PAD.x + ((t - t0) / span) * (width - PAD.x * 2);
  const y = (price: number) => plotY(scale.at(price));
  const sampleX = (i: number) => PAD.x + (i / (SAMPLES - 1)) * (width - PAD.x * 2);
  const line = shape.map((v, i) => `${i ? "L" : "M"}${sampleX(i).toFixed(1)},${plotY(v).toFixed(1)}`).join("");
  const area = `${line}L${sampleX(SAMPLES - 1).toFixed(1)},${H}L${PAD.x},${H}Z`;
  const endY = plotY(shape.at(-1) ?? 0.5);

  const shown = active === null ? undefined : points[active];
  const scrub = (e: PointerEvent<SVGSVGElement>) => {
    const rect = e.currentTarget.getBoundingClientRect();
    const t = t0 + ((e.clientX - rect.left - PAD.x) / (rect.width - PAD.x * 2)) * span;
    let best = 0;
    points.forEach((p, i) => Math.abs(p.t - t) < Math.abs((points[best]?.t ?? t0) - t) && (best = i));
    if (best === active) return;
    setActive(best);
    onScrub?.(points[best] ?? null);
  };
  const release = () => {
    setActive(null);
    onScrub?.(null);
  };

  const iMin = points.findIndex((p) => p.price === scale.min);
  const iMax = points.findIndex((p) => p.price === scale.max);
  const anchor = (px: number) => (px < width * 0.2 ? "start" : px > width * 0.8 ? "end" : "middle");
  const mark = (i: number, above: boolean) => {
    const p = points[i];
    if (!p) return null;
    return (
      <text x={x(p.t)} y={y(p.price) + (above ? -9 : 17)} textAnchor={anchor(x(p.t))} className="fill-muted font-mono text-[11px] tabular-nums motion-safe:animate-rise" style={MARKS_IN}>
        {formatPrice(p.price)}
      </text>
    );
  };

  return (
    <div ref={box} className={cn("transition-opacity duration-300", dimmed && "opacity-45", className)}>
      <svg
        width={width}
        height={H}
        role="img"
        aria-label={label}
        className="block touch-pan-y overflow-visible select-none"
        onPointerMove={scrub}
        onPointerDown={scrub}
        onPointerLeave={release}
        onPointerCancel={release}
      >
        <defs>
          <linearGradient id={gradientId} x1="0" x2="0" y1="0" y2="1">
            <stop offset="0%" style={{ stopColor: color, stopOpacity: 0.2, transition: TONE_EASE }} />
            <stop offset="100%" style={{ stopColor: color, stopOpacity: 0, transition: TONE_EASE }} />
          </linearGradient>
        </defs>
        {annotate && [scale.max, scale.min].map((v) => <line key={v} x1={0} x2={width} y1={y(v)} y2={y(v)} stroke="var(--color-line)" strokeWidth={1} />)}
        <path d={area} fill={`url(#${gradientId})`} className="motion-safe:animate-rise" style={WASH_IN} />
        <path
          d={line}
          pathLength={1}
          strokeDasharray={1}
          fill="none"
          strokeWidth={2}
          strokeLinejoin="round"
          strokeLinecap="round"
          className="motion-safe:animate-draw"
          style={{ stroke: color, transition: TONE_EASE }}
        />
        {annotate && (
          // Keyed by the series: a new range's labels land after its line has morphed into place.
          <g key={`${t0}:${points.length}`}>
            {mark(iMax, true)}
            {mark(iMin, false)}
            <circle cx={x(points[iMin]?.t ?? t0)} cy={y(scale.min)} r={3.5} fill="var(--color-surface)" strokeWidth={2} className={MARK} style={{ ...MARKS_IN, stroke: color }} />
          </g>
        )}
        {/* Hidden, not unmounted, while scrubbing: remounting would replay its entrance. */}
        <g className={cn(shown && "invisible")}>
          {live && <circle cx={x(last.t)} cy={endY} r={5} className="origin-center transform-fill motion-safe:animate-halo" style={{ fill: color, opacity: 0, transition: TONE_EASE }} />}
          <circle cx={x(last.t)} cy={endY} r={5} stroke="var(--color-surface)" strokeWidth={2} className={MARK} style={{ ...MARKS_IN, fill: color, transition: TONE_EASE }} />
        </g>
        {shown && (
          <g pointerEvents="none">
            <line x1={x(shown.t)} x2={x(shown.t)} y1={PAD.top - 8} y2={H} stroke="var(--color-muted)" strokeWidth={1} />
            <circle cx={x(shown.t)} cy={y(shown.price)} r={5} stroke="var(--color-surface)" strokeWidth={2} style={{ fill: color }} />
          </g>
        )}
      </svg>
    </div>
  );
}
