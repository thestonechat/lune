import { ArrowUpRight } from 'lucide-react';
import type { ReactNode } from 'react';
import { cn } from './cn';

export function ExternalLink({ href, children, className }: { href: string; children: ReactNode; className?: string }) {
  return (
    <a href={href} target="_blank" rel="noreferrer noopener" className={cn('inline-flex items-center gap-0.5 text-accent underline-offset-2 hover:underline [&_svg]:size-3.5', className)}>
      {children}
      <ArrowUpRight aria-hidden />
      <span className="sr-only">(opens in a new tab)</span>
    </a>
  );
}
