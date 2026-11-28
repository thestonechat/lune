import { ExternalLink } from "lucide-react";
import type { ComponentProps, CSSProperties, ReactNode } from "react";
import { cn, shortAddress } from "./format";

const GLOW = { ok: "bg-ok/25", danger: "bg-danger/25" } as const;

/**
 * The shared card surface. `glow` blends a soft blurred light into the top-right corner (success / failure),
 * `backdrop` is decoration painted behind the content (e.g. a token logo watermark). Both are clipped by the radius;
 * a plain card doesn't clip, so focus rings and popovers inside it aren't cut off.
 * A success card also pulses a soft ok ring once as it appears; a danger card gets a red border (set here: utilities of
 * the same property don't override each other reliably).
 */
export function Card({ glow, backdrop, className, children, ...props }: ComponentProps<"div"> & { glow?: keyof typeof GLOW; backdrop?: ReactNode }) {
  return (
    <div className={cn("rounded-card border bg-surface p-4", glow === "danger" ? "border-danger/30" : "border-line", (glow !== undefined || backdrop != null) && "relative isolate overflow-hidden", className)} {...props}>
      {glow && <span aria-hidden className={cn("pointer-events-none absolute -top-24 -right-20 -z-10 size-56 rounded-full blur-3xl", GLOW[glow])} />}
      {glow === "ok" && (
        <span
          aria-hidden
          className="pointer-events-none absolute inset-0 -z-10 rounded-[inherit] opacity-0 shadow-[inset_0_0_32px_color-mix(in_oklab,var(--color-ok)_22%,transparent)] inset-ring-2 inset-ring-ok/40 motion-safe:animate-glow"
        />
      )}
      {backdrop}
      {children}
    </div>
  );
}

/** A list row's rise-in delay: 40ms apart, capped so long lists don't drag. Pair with `motion-safe:animate-rise`. */
export const stagger = (i: number): CSSProperties => ({ animationDelay: `${Math.min(i, 8) * 40}ms` });

const PILL = {
  ok: "bg-ok/12 text-ok",
  warn: "bg-warn/12 text-warn",
  danger: "bg-danger/12 text-danger",
  accent: "bg-accent-soft text-accent",
  muted: "bg-surface-2 text-muted",
} as const;
export type PillTone = keyof typeof PILL;

export function Pill({ tone = "muted", children, className }: { tone?: PillTone; children: ReactNode; className?: string }) {
  return (
    <span className={cn("inline-flex h-6 shrink-0 items-center gap-1 rounded-full px-2.5 text-[12px] font-medium whitespace-nowrap [&_svg]:size-3.5", PILL[tone], className)}>
      {children}
    </span>
  );
}

const AMOUNT = { md: "text-[28px]", lg: "text-[36px]" } as const;

/** Money in the display serif, the unit beside it in mono (brand pattern). */
export function Amount({ value, unit, size = "md", className }: { value: string; unit?: string; size?: keyof typeof AMOUNT; className?: string }) {
  return (
    <span className={cn("inline-flex items-baseline font-display leading-none tracking-[-0.01em] tabular-nums", AMOUNT[size], className)}>
      {value}
      {unit && <small className="ml-1.5 font-mono text-[12px] tracking-normal text-muted">{unit}</small>}
    </span>
  );
}

/** Accessible usage bar. Turns warn at 80%, danger at 100%. */
export function Meter({ value, max, label, className }: { value: number; max: number; label: string; className?: string }) {
  const pct = max > 0 ? Math.min(100, (value / max) * 100) : 0;
  const tone = pct >= 100 ? "bg-danger" : pct >= 80 ? "bg-warn" : "bg-accent";
  return (
    <div role="meter" aria-label={label} aria-valuemin={0} aria-valuemax={max} aria-valuenow={value} className={cn("h-2 overflow-hidden rounded-full bg-accent-soft", className)}>
      <div className={cn("h-full rounded-full transition-[width] duration-700 ease-out", tone)} style={{ width: `${pct}%` }} />
    </div>
  );
}

/** "Explorer aSbo9y…DwPjpW ↗" — a transaction on Solana Explorer, new tab. */
export function ExplorerLink({ href, signature, label }: { href: string; signature: string; label: string }) {
  return (
    <a href={href} target="_blank" rel="noreferrer noopener" className="inline-flex min-h-11 items-center gap-1.5 text-[14px] font-medium text-accent hover:text-accent-strong">
      {label}
      <span className="font-mono text-[12px] font-normal text-muted">{shortAddress(signature, 6)}</span>
      <ExternalLink className="size-3.5" aria-hidden />
      <span className="sr-only">(opens Solana Explorer in a new tab)</span>
    </a>
  );
}

/** Footer row of a transaction card: explorer link on the left, the app's own link on the right. */
export function LinkRow({ children }: { children: ReactNode }) {
  return <div className="mt-1 -mb-2 flex flex-wrap items-center justify-between gap-x-4">{children}</div>;
}
