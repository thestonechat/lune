import type { HTMLAttributes } from 'react';
import { cn } from './cn';

/** Small uppercase mono label above a value or section — the brand's "eyebrow". */
export function Eyebrow({ className, ...rest }: HTMLAttributes<HTMLSpanElement>) {
  return <span className={cn('font-mono text-[11px] tracking-[0.08em] text-muted uppercase', className)} {...rest} />;
}
