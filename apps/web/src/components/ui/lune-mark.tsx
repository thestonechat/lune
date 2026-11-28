import { useId } from "react";
import { cn } from "./cn";

/** Orbit mark (design/icons/lune-orbit-mark.svg), currentColor. */
export function LuneMark({ className, title }: { className?: string; title?: string }) {
  // Unique per instance: hidden routes stay in the DOM (Activity), so a shared id could resolve to a hidden clipPath.
  const clipId = useId();
  return (
    <svg viewBox="0 0 100 100" className={className} role={title ? "img" : undefined} aria-hidden={title ? undefined : true} aria-label={title}>
      <defs>
        <clipPath id={clipId}>
          <rect x="0" y="50" width="100" height="50" />
        </clipPath>
      </defs>
      <g transform="rotate(-22 50 50)">
        <ellipse cx="50" cy="50" rx="36" ry="13" fill="none" stroke="currentColor" strokeWidth="3" opacity=".55" />
      </g>
      <circle cx="50" cy="50" r="17" fill="currentColor" />
      <g transform="rotate(-22 50 50)">
        <ellipse cx="50" cy="50" rx="36" ry="13" fill="none" stroke="currentColor" strokeWidth="3" clipPath={`url(#${clipId})`} />
        <circle cx="84" cy="55" r="5" fill="currentColor" />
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
