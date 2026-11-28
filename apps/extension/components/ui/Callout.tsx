import { CircleAlert, CircleCheck, Info, ShieldAlert, TriangleAlert } from 'lucide-react';
import type { ReactNode } from 'react';
import { cn } from './cn';

export type CalloutTone = 'info' | 'ok' | 'warning' | 'danger' | 'shield';

const STYLES: Record<CalloutTone, { box: string; icon: ReactNode }> = {
  info: { box: 'border-accent/25 bg-accent-soft/60 text-ink', icon: <Info className="text-accent" /> },
  ok: { box: 'border-ok/30 bg-ok/10 text-ink', icon: <CircleCheck className="text-ok" /> },
  warning: { box: 'border-warn/30 bg-warn/8 text-ink', icon: <TriangleAlert className="text-warn" /> },
  danger: { box: 'border-danger/35 bg-danger/8 text-ink', icon: <CircleAlert className="text-danger" /> },
  shield: { box: 'border-danger/45 bg-danger/12 text-ink', icon: <ShieldAlert className="text-danger" /> },
};

/** Inline warning/notice. Icon + text, never color alone. */
export function Callout({ tone = 'info', title, children, className }: { tone?: CalloutTone; title?: ReactNode; children?: ReactNode; className?: string }) {
  const style = STYLES[tone];
  return (
    <div role={tone === 'danger' || tone === 'shield' ? 'alert' : undefined} className={cn('flex gap-2.5 rounded-xl border p-3 text-[13px] leading-snug break-words', style.box, className)}>
      <span className="mt-px shrink-0 [&_svg]:size-4" aria-hidden>
        {style.icon}
      </span>
      <div className="grid min-w-0 grid-cols-1 gap-0.5">
        {title && <p className="text-[14px] font-medium text-ink">{title}</p>}
        {children && <div className="text-muted">{children}</div>}
      </div>
    </div>
  );
}
