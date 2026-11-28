import { cn } from '@/components/ui/cn';

const PILL = 'inline-flex h-4 min-w-4 items-center justify-center rounded-full bg-accent-soft px-1 font-mono text-[11px] leading-none text-accent tabular';

/** Numbered source marker: "[2]" in the answer text, and the matching number in the sources card. */
export function Citation({ n, source, className }: { n: number; source?: { title: string; url: string }; className?: string }) {
  if (!source) return <span className={cn(PILL, className)}>{n}</span>;
  return (
    <a
      href={source.url}
      target="_blank"
      rel="noreferrer noopener"
      aria-label={`Source ${n}: ${source.title} (opens in a new tab)`}
      title={source.title}
      className={cn(PILL, 'transition-colors hover:bg-accent hover:text-bg', className)}
    >
      {n}
    </a>
  );
}
