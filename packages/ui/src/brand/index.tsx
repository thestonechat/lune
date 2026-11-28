/**
 * @lune/ui/brand — the Lune marks, shared by the PWA and the extension. Theme colors only (currentColor + tokens),
 * so they work in dark and light. Source: design/icons/lune-orbit-mark.svg.
 */
import { useId } from "react";
import { cn } from "../chat/format";

/**
 * The orbit mark: a planet with the agent's orbit around it, in currentColor. `moonClassName` colors the orbiting moon
 * on its own (the lockup lights it in ink, like the app icon). `animate`: the orbit swings in once (reduced-motion safe).
 * `tight`: the box hugs the drawing (77×44) instead of the icon's square with padding — for sitting next to type.
 */
export function OrbitMark({ className, moonClassName, title, animate = false, tight = false }: { className?: string; moonClassName?: string; title?: string; animate?: boolean; tight?: boolean }) {
  // Unique per instance: hidden routes stay in the DOM, so a shared id could resolve to a hidden clipPath.
  const clip = useId();
  return (
    <svg viewBox={tight ? "12 28 78 44" : "0 0 100 100"} overflow="visible" className={cn(animate && "motion-safe:animate-orbit-in", className)} role={title ? "img" : undefined} aria-label={title} aria-hidden={title ? undefined : true}>
      <defs>
        <clipPath id={clip}>
          <rect x="0" y="50" width="100" height="50" />
        </clipPath>
      </defs>
      <g transform="rotate(-22 50 50)">
        <ellipse cx="50" cy="50" rx="36" ry="13" fill="none" stroke="currentColor" strokeWidth="3" opacity=".55" />
      </g>
      <circle cx="50" cy="50" r="17" fill="currentColor" />
      <g transform="rotate(-22 50 50)">
        <ellipse cx="50" cy="50" rx="36" ry="13" fill="none" stroke="currentColor" strokeWidth="3" clipPath={`url(#${clip})`} />
        <circle cx="84" cy="55" r="5" fill="currentColor" className={moonClassName} />
      </g>
    </svg>
  );
}

/** Lowercase italic wordmark: lune. */
export function Wordmark({ className }: { className?: string }) {
  return (
    <span className={cn("font-display italic leading-none tracking-[-0.02em]", className)}>
      lune<span className="text-accent">.</span>
    </span>
  );
}

/**
 * Mark + wordmark, sized by the font size you give it (`text-[34px]` → a 33px-wide mark). The mark sits optically on the
 * wordmark's x-height rather than its line box, and its orbit swings in once on mount.
 */
export function Lockup({ className, animate = true }: { className?: string; animate?: boolean }) {
  return (
    <span role="img" aria-label="Lune" className={cn("inline-flex items-center gap-[0.26em] leading-none text-ink", className)}>
      <OrbitMark tight animate={animate} moonClassName="fill-ink" className="h-[0.55em] w-[0.975em] shrink-0 translate-y-[0.08em] text-accent" />
      <Wordmark className="-translate-y-[0.02em]" />
    </span>
  );
}
