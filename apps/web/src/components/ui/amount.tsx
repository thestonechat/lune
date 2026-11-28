"use client";

import { animate, motion, useMotionValue, useReducedMotion, useTransform } from "motion/react";
import { useEffect } from "react";
import { cn } from "./cn";
import { duration, easeOut } from "./motion";

const sizes = {
  hero: "text-[64px] leading-[0.95]",
  xl: "text-[52px] leading-none",
  lg: "text-[40px] leading-none",
  md: "text-[28px] leading-none",
  sm: "text-[20px] leading-none",
};

/** Money in Instrument Serif; the unit sits beside it in Geist Mono (brand pattern). */
export function AmountDisplay({
  value,
  unit,
  size = "lg",
  sign,
  className,
}: {
  value: string;
  unit?: string;
  size?: keyof typeof sizes;
  sign?: "+" | "−";
  className?: string;
}) {
  return (
    <span className={cn("inline-flex items-baseline font-display tracking-[-0.01em] tabular-nums", sizes[size], className)}>
      {sign}
      {value}
      {unit && <small className="ml-1.5 font-mono text-[0.3em] tracking-normal text-muted">{unit}</small>}
    </span>
  );
}

const usdParts = (v: number) => v.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 }).split(".");

/**
 * "$1,644.80" → ["$1,644", ".80"] so cents can be visually quieter. A new value ticks up (or down) from the one
 * shown; the first value, cached or not, appears as is.
 */
export function UsdHero({ value, className }: { value: number; className?: string }) {
  const shown = useMotionValue(value);
  const reduce = useReducedMotion();
  const whole = useTransform(shown, (v) => `$${usdParts(v)[0]}`);
  const cents = useTransform(shown, (v) => `.${usdParts(v)[1]}`);
  useEffect(() => {
    if (reduce) {
      shown.set(value);
      return;
    }
    const tick = animate(shown, value, { duration: duration.slow, ease: easeOut });
    return () => tick.stop();
  }, [shown, value, reduce]);
  if (!Number.isFinite(value)) return null;
  return (
    <span className={cn("font-display text-[64px] leading-[0.95] tracking-[-0.02em] tabular-nums", className)}>
      <motion.span>{whole}</motion.span>
      <motion.span className="text-muted">{cents}</motion.span>
    </span>
  );
}
