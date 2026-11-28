import type { Approval } from '@lune/core/contracts';
import { ChevronRight, Clock, ShieldAlert } from 'lucide-react';
import type { Tone } from '@/components/ui/Badge';
import { cn } from '@/components/ui/cn';
import { APPROVAL_ICON, APPROVAL_STATUS, approvalAmount, approvalStatusLabel, approvalSuspicious, approvalTitle } from '@/components/wallet/approvalMeta';
import { formatCountdown, formatMoney, formatRelativeTime } from '@/lib/format';
import { useBaseMint } from '@/hooks/useAllowance';

const TILE: Record<Tone, string> = {
  neutral: 'bg-surface-2 text-muted',
  accent: 'bg-accent-soft text-accent',
  ok: 'bg-ok/12 text-ok',
  warn: 'bg-warn/12 text-warn',
  danger: 'bg-danger/12 text-danger',
};

function Subtitle({ approval, suspicious }: { approval: Approval; suspicious: boolean }) {
  if (approval.status !== 'pending') {
    return `${approvalStatusLabel(approval)} · ${formatRelativeTime(approval.decidedAt ?? approval.createdAt)}`;
  }
  if (suspicious) return <span className="text-danger">May come from a manipulated AI</span>;
  const amount = approvalAmount(approval.payload);
  return (
    <>
      {amount && `${formatMoney(amount)} · `}
      <span className="text-warn">{APPROVAL_STATUS.pending.label}</span>
    </>
  );
}

/** One approval in the list. Pending rows count down; decided rows say how they ended through the icon tone. */
export function ApprovalRow({ approval, now, onOpen }: { approval: Approval; now: number; onOpen: () => void }) {
  const suspicious = approvalSuspicious(approval);
  const base = useBaseMint();
  const pending = approval.status === 'pending';
  const Icon = suspicious && pending ? ShieldAlert : APPROVAL_ICON[approval.payload.kind];
  const tone: Tone = suspicious && pending ? 'danger' : APPROVAL_STATUS[approval.status].tone;
  const left = Date.parse(approval.expiresAt) - now;

  return (
    <button
      type="button"
      onClick={onOpen}
      className={cn(
        'group flex min-h-14 w-full min-w-0 items-center gap-3 px-3.5 py-3 text-left transition-[background-color,transform] duration-150 hover:bg-surface-2 active:scale-[0.985] motion-reduce:active:scale-100',
        suspicious && pending && 'bg-danger/6',
      )}
    >
      <span aria-hidden className={cn('flex size-9 shrink-0 items-center justify-center rounded-full [&_svg]:size-[17px]', TILE[tone])}>
        <Icon />
      </span>
      <span className="min-w-0 flex-1">
        <span className="block truncate text-sm leading-5 font-medium text-ink">{approvalTitle(approval.payload, base)}</span>
        <span className="block truncate text-[13px] leading-5 text-muted">
          <Subtitle approval={approval} suspicious={suspicious} />
        </span>
      </span>
      {pending && (
        <span className="inline-flex shrink-0 items-center gap-1 font-mono text-[12px] text-warn tabular">
          <Clock aria-hidden className="size-3.5" />
          {formatCountdown(left)}
          <span className="sr-only"> left to decide</span>
        </span>
      )}
      <ChevronRight aria-hidden className="size-4 shrink-0 text-muted transition-transform duration-150 group-hover:translate-x-0.5 motion-reduce:transition-none" />
    </button>
  );
}
