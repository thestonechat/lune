import type { ReactNode } from "react";
import { cn } from "./cn";

/** Label/value rows with hairline dividers (receipts, approval details). Wrap in a Card. */
export function DetailList({ children, className }: { children: ReactNode; className?: string }) {
  return <dl className={cn("divide-y divide-line px-4", className)}>{children}</dl>;
}

/** `stacked` puts the value under the label — for long values like full addresses. */
export function DetailRow({ label, children, stacked = false }: { label: ReactNode; children: ReactNode; stacked?: boolean }) {
  return (
    <div className={cn("py-3.5", stacked ? "space-y-1.5" : "flex items-baseline justify-between gap-4")}>
      <dt className="shrink-0 text-[14px] text-muted">{label}</dt>
      <dd className={cn("min-w-0 text-[15px] text-ink", !stacked && "text-right")}>{children}</dd>
    </div>
  );
}
