import type { ReactNode } from "react";
import { cn } from "./cn";

const tones = {
  ok: "bg-ok/12 text-ok",
  warn: "bg-warn/12 text-warn",
  danger: "bg-danger/12 text-danger",
  accent: "bg-accent-soft text-accent",
  muted: "bg-surface-2 text-muted",
};

export type PillTone = keyof typeof tones;

export function StatusPill({ tone = "muted", children, className }: { tone?: PillTone; children: ReactNode; className?: string }) {
  return (
    <span className={cn("inline-flex h-6 items-center gap-1 whitespace-nowrap rounded-full px-2.5 text-[12px] font-medium", tones[tone], className)}>
      {children}
    </span>
  );
}
