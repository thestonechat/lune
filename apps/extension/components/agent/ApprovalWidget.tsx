import type { Approval } from '@lune/core/contracts';
import { Card, isRiskyApproval } from '@lune/ui/chat';
import { useQuery } from '@tanstack/react-query';
import { CircleCheck, CircleX, Clock3, Fingerprint, Info, ShieldAlert, ShieldX } from 'lucide-react';
import { useState, type ReactNode } from 'react';
import { Button } from '@/components/ui/Button';
import { cn } from '@/components/ui/cn';
import { ExternalLink } from '@/components/ui/ExternalLink';
import { Spinner } from '@/components/ui/Spinner';
import { ApproveSheet } from '@/components/wallet/ApproveSheet';
import { WarningList } from '@/components/wallet/WarningList';
import { useAllowance } from '@/hooks/useAllowance';
import { useDecideApproval } from '@/hooks/useApprovalDecision';
import { api } from '@/lib/api/client';
import { queries } from '@/lib/queries';
import { describeApproval } from './describe';

function Outcome({ icon, tone, children }: { icon: ReactNode; tone: 'ok' | 'muted' | 'danger'; children: ReactNode }) {
  const color = tone === 'ok' ? 'text-ok' : tone === 'danger' ? 'text-danger' : 'text-muted';
  return (
    <p className={cn('flex items-center gap-1.5 text-[13px] font-medium [&_svg]:size-4 [&_svg]:shrink-0', color)}>
      {icon}
      {children}
    </p>
  );
}

function ApprovalOutcome({ approval }: { approval: Approval }) {
  switch (approval.status) {
    case 'executed':
      return (
        <div className="flex flex-wrap items-center justify-between gap-2">
          <Outcome icon={<CircleCheck />} tone="ok">Approved and signed</Outcome>
          {approval.explorerUrl && (
            <ExternalLink href={approval.explorerUrl} className="text-[13px]">
              Explorer
            </ExternalLink>
          )}
        </div>
      );
    case 'approved':
      return <Outcome icon={<Spinner />} tone="muted">Approved — sending…</Outcome>;
    case 'rejected':
      return <Outcome icon={<CircleX />} tone="muted">{approval.error ?? 'You rejected this. Nothing happened.'}</Outcome>;
    case 'expired':
      return <Outcome icon={<Clock3 />} tone="muted">This request expired. Ask again if you still want it.</Outcome>;
    case 'failed':
      return <Outcome icon={<CircleX />} tone="danger">{approval.error ?? "It didn't go through. Nothing moved."}</Outcome>;
    case 'pending':
      return null;
  }
}

/**
 * Something only the owner can sign. Reflects the live status (approved here, in the popup or on the phone).
 * A risky request (see `isRiskyApproval`) gets the approval screen's treatment: red glow, Reject first.
 */
export function ApprovalWidget({ approval: initial }: { approval: Approval }) {
  const { data: approval } = useQuery({ ...queries.approval(api, initial.id), initialData: initial });
  const { reject } = useDecideApproval(approval.id);
  const [signing, setSigning] = useState(false);
  const { data: allowance } = useAllowance();
  const { title, detail, confirm } = describeApproval(approval.payload, allowance?.token.mint);
  const warnings = approval.simulation?.warnings.filter((w) => w.severity !== 'info') ?? [];
  const pending = approval.status === 'pending';
  const risky = pending && isRiskyApproval(approval);

  return (
    <>
    <Card glow={risky ? 'danger' : undefined} className="grid gap-3">
      <div className="grid gap-0.5">
        {risky && (
          <p className="mb-1 flex items-center gap-1.5 text-[13px] font-medium text-danger">
            <ShieldAlert className="size-4" aria-hidden />
            Check carefully
          </p>
        )}
        <p className="text-[15px] leading-snug font-medium">{title}</p>
        {detail && <p className="text-[13px] text-muted">{detail}</p>}
      </div>
      {approval.reason && pending && (
        <p className="flex items-start gap-1.5 text-[13px] leading-snug text-muted">
          <Info className="mt-0.5 size-3.5 shrink-0 text-accent" aria-hidden />
          {approval.reason}
        </p>
      )}
      <WarningList warnings={warnings} />
      {risky ? (
        <div className="grid gap-2">
          <Button block onClick={() => reject.mutate()} loading={reject.isPending} icon={<ShieldX className="size-4" />}>
            Reject
          </Button>
          <Button variant="danger" block onClick={() => setSigning(true)} disabled={reject.isPending}>
            Approve anyway
          </Button>
        </div>
      ) : pending ? (
        <div className="grid grid-cols-2 gap-2">
          <Button variant="secondary" onClick={() => reject.mutate()} loading={reject.isPending}>
            Reject
          </Button>
          <Button variant="accent" icon={<Fingerprint className="size-4" />} onClick={() => setSigning(true)} disabled={reject.isPending}>
            Approve
          </Button>
        </div>
      ) : (
        <ApprovalOutcome approval={approval} />
      )}
      {reject.error && (
        <p role="alert" className="text-[12px] text-danger">
          {reject.error.message}
        </p>
      )}
    </Card>
    {/* Outside the card: its glow isolates a stacking context the fixed sheet couldn't rise above. */}
    <ApproveSheet approval={approval} open={signing} onClose={() => setSigning(false)} confirmLabel={risky ? 'Approve anyway' : confirm} />
    </>
  );
}
