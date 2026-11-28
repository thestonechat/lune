import type { LucideIcon } from "lucide-react";
import type { ReactNode } from "react";
import { cn } from "./cn";

/** Centered icon + title + copy for empty lists and not-found screens. */
export function EmptyState({ icon: Icon, title, children, action, className }: { icon: LucideIcon; title: ReactNode; children?: ReactNode; action?: ReactNode; className?: string }) {
  return (
    <div className={cn("flex flex-col items-center px-6 py-12 text-center", className)}>
      <span className="inline-flex size-14 items-center justify-center rounded-full bg-surface-2 text-muted">
        <Icon className="size-6" aria-hidden />
      </span>
      <h2 className="mt-4 font-display text-[28px] leading-tight text-balance">{title}</h2>
      {children && <p className="mt-1.5 max-w-xs text-[15px] text-muted text-pretty">{children}</p>}
      {action && <div className="mt-6 w-full max-w-xs">{action}</div>}
    </div>
  );
}
