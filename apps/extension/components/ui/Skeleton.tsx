import { cn } from './cn';

export function Skeleton({ className }: { className?: string }) {
  return (
    <div
      aria-hidden
      className={cn('animate-shimmer rounded-lg bg-[linear-gradient(90deg,var(--color-surface-2)_0%,var(--color-line)_50%,var(--color-surface-2)_100%)] bg-[length:200%_100%]', className)}
    />
  );
}
