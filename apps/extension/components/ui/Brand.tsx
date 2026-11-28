/** The Lune marks live in @lune/ui/brand (shared with the PWA); these keep the extension's default sizes. */
import { OrbitMark as SharedOrbitMark, Wordmark as SharedWordmark } from '@lune/ui/brand';
import { cn } from './cn';

export { Lockup } from '@lune/ui/brand';

/** The Orbit mark (moon + agent orbiting it), drawn in currentColor. */
export function OrbitMark({ className, title }: { className?: string; title?: string }) {
  return <SharedOrbitMark className={cn('size-6', className)} title={title} />;
}

/** Lowercase italic wordmark: lune. */
export function Wordmark({ className }: { className?: string }) {
  return <SharedWordmark className={cn('text-2xl', className)} />;
}
