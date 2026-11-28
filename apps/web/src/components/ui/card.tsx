import type { ComponentProps, ReactNode } from "react";
import { cn } from "./cn";

export function Card({ className, ...props }: ComponentProps<"div">) {
  return <div className={cn("rounded-card border border-line bg-surface", className)} {...props} />;
}

/** Mono, uppercase micro-label — the brand's "eyebrow". */
export function Eyebrow({ className, ...props }: ComponentProps<"span">) {
  return <span className={cn("font-mono text-[11px] uppercase tracking-[0.08em] text-muted", className)} {...props} />;
}

export function SectionTitle({ children, action }: { children: ReactNode; action?: ReactNode }) {
  return (
    // With an action (a 44px tap target), align the two texts on their baseline; alone, the title sits at the bottom.
    <div className={cn("mb-2.5 flex min-h-11 justify-between gap-3 px-1", action ? "items-baseline" : "items-end")}>
      <h2 className="font-mono text-[11px] uppercase tracking-[0.08em] text-muted">{children}</h2>
      {action}
    </div>
  );
}
