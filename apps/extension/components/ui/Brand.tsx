import { useId } from 'react';
import { cn } from './cn';

/** The Orbit mark (moon + agent orbiting it), drawn in currentColor. Source: design/icons/lune-orbit-mark.svg. */
export function OrbitMark({ className, title }: { className?: string; title?: string }) {
  const clip = useId();
  return (
    <svg viewBox="0 0 100 100" className={cn('size-6', className)} role={title ? 'img' : undefined} aria-label={title} aria-hidden={title ? undefined : true}>
      <clipPath id={clip}>
        <rect x="0" y="50" width="100" height="50" />
      </clipPath>
      <g transform="rotate(-22 50 50)">
        <ellipse cx="50" cy="50" rx="36" ry="13" fill="none" stroke="currentColor" strokeWidth="3" opacity=".55" />
      </g>
      <circle cx="50" cy="50" r="17" fill="currentColor" />
      <g transform="rotate(-22 50 50)">
        <ellipse cx="50" cy="50" rx="36" ry="13" fill="none" stroke="currentColor" strokeWidth="3" clipPath={`url(#${clip})`} />
        <circle cx="84" cy="55" r="5" fill="currentColor" />
      </g>
    </svg>
  );
}

/** Lowercase italic wordmark: lune. */
export function Wordmark({ className }: { className?: string }) {
  return (
    <span className={cn('font-display text-2xl leading-none tracking-[-0.02em] italic', className)}>
      lune<span className="text-accent">.</span>
    </span>
  );
}
