import type { Approval } from '@lune/core/contracts';
import { Clock } from 'lucide-react';
import { Card } from '@lune/ui/chat';
import { cn } from '@/components/ui/cn';
import { REQUESTED_VIA } from '@/components/wallet/approvalMeta';
import { DetailRow } from '@/components/wallet/ApprovalSummary';
import { formatCountdown } from '@/lib/format';

/** Why you're being asked, where it came from, and how long it stays open. */
export function ApprovalContext({ approval, msLeft }: { approval: Approval; msLeft: number }) {
  return (
    <Card>
      <dl className="divide-y divide-line text-[13px] leading-5">
        {approval.reason && (
          <DetailRow label="Why you're asked" stacked>
            <span className="text-pretty">{approval.reason}</span>
          </DetailRow>
        )}
        <DetailRow label="Requested via">{REQUESTED_VIA[approval.requestedVia]}</DetailRow>
        <DetailRow label="Expires in">
          <span className={cn('inline-flex items-center gap-1.5 font-mono tabular', msLeft < 60_000 && 'text-warn')}>
            <Clock aria-hidden className="size-3.5" />
            {formatCountdown(msLeft)}
          </span>
        </DetailRow>
      </dl>
    </Card>
  );
}
