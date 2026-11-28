import { ChevronRight } from "lucide-react";
import type { CSSProperties, ReactNode } from "react";
import { cn } from "./cn";
import { pressWide } from "./motion";
import { PrefetchLink } from "./prefetch-link";

/** Card that stacks rows with hairline dividers. */
export function ListGroup({ children, className, style }: { children: ReactNode; className?: string; style?: CSSProperties }) {
  return (
    <div className={cn("divide-y divide-line overflow-hidden rounded-card border border-line bg-surface", className)} style={style}>
      {children}
    </div>
  );
}

interface RowProps {
  leading?: ReactNode;
  title: ReactNode;
  subtitle?: ReactNode;
  trailing?: ReactNode;
  href?: string;
  onClick?: () => void;
  chevron?: boolean;
  className?: string;
}

export function ListRow({ leading, title, subtitle, trailing, href, onClick, chevron = !!href, className }: RowProps) {
  const body = (
    <>
      {leading}
      <span className="min-w-0 flex-1">
        <span className="block truncate text-[15px] font-medium text-ink">{title}</span>
        {subtitle && <span className="mt-0.5 block truncate text-[13px] text-muted">{subtitle}</span>}
      </span>
      {trailing && <span className="shrink-0 text-right">{trailing}</span>}
      {chevron && <ChevronRight className="size-4 shrink-0 text-muted" aria-hidden />}
    </>
  );
  const cls = cn("flex min-h-16 w-full items-center gap-3 px-4 py-3 text-left", (href || onClick) && cn("transition-[background-color,transform] duration-150 active:bg-surface-2 hover:bg-surface-2/60", pressWide), className);
  if (href)
    return (
      <PrefetchLink href={href} onClick={onClick} className={cls}>
        {body}
      </PrefetchLink>
    );
  if (onClick)
    return (
      <button type="button" onClick={onClick} className={cls}>
        {body}
      </button>
    );
  return <div className={cls}>{body}</div>;
}
