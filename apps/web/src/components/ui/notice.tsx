import { CircleCheck, Info, OctagonX, TriangleAlert } from "lucide-react";
import type { ReactNode } from "react";
import { cn } from "./cn";

const tones = {
  info: { box: "border-accent/25 bg-accent-soft/60", icon: "text-accent", Icon: Info },
  ok: { box: "border-ok/30 bg-ok/10", icon: "text-ok", Icon: CircleCheck },
  warn: { box: "border-warn/35 bg-warn/10", icon: "text-warn", Icon: TriangleAlert },
  danger: { box: "border-danger/40 bg-danger/10", icon: "text-danger", Icon: OctagonX },
};

export type NoticeTone = keyof typeof tones;

/** Inline callout. Always has an icon + title so meaning never relies on color alone. */
export function Notice({ tone = "info", title, children, className }: { tone?: NoticeTone; title: ReactNode; children?: ReactNode; className?: string }) {
  const t = tones[tone];
  return (
    <div role={tone === "danger" ? "alert" : undefined} className={cn("flex gap-3 rounded-xl border p-3.5", t.box, className)}>
      <t.Icon className={cn("mt-0.5 size-5 shrink-0", t.icon)} aria-hidden />
      <div className="min-w-0">
        <p className="text-[15px] font-medium leading-snug text-ink">{title}</p>
        {children && <div className="mt-1 text-[14px] leading-snug text-muted">{children}</div>}
      </div>
    </div>
  );
}
