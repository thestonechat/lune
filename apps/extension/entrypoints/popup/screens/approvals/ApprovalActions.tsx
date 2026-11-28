import type { Approval } from '@lune/core/contracts';
import { Fingerprint, ShieldX } from 'lucide-react';
import { useCallback, useState } from 'react';
import { Button } from '@/components/ui/Button';
import { Callout } from '@/components/ui/Callout';
import { ApproveSheet } from '@/components/wallet/ApproveSheet';
import { CONFIRM_LABEL, movesFunds } from '@/components/wallet/approvalMeta';
import { useDecideApproval } from '@/hooks/useApprovalDecision';

/** Reject / Approve bar. For risky requests (any danger warning) the safe choice becomes the primary one. */
export function ApprovalActions({ approval, risky }: { approval: Approval; risky: boolean }) {
  const [signing, setSigning] = useState(false);
  const { reject } = useDecideApproval(approval.id);
  const busy = reject.isPending;
  const rejectNow = () => reject.mutate();
  // Stable: the screen re-renders every second for the countdown, and Sheet re-runs its focus effect on a new onClose.
  const closeSheet = useCallback(() => setSigning(false), []);

  return (
    <>
      <div className="shrink-0 border-t border-line bg-bg/90 px-4 pt-3 pb-4 backdrop-blur">
        {reject.error && (
          <Callout tone="danger" title="Couldn't reject" className="mb-3">
            {reject.error.message}
          </Callout>
        )}
        {risky ? (
          <div className="grid grid-cols-1 gap-2">
            <Button size="lg" block onClick={rejectNow} loading={busy} icon={<ShieldX className="size-4" />}>
              {busy ? 'Rejecting…' : movesFunds(approval.payload) ? 'Reject, send nothing' : 'Reject, change nothing'}
            </Button>
            <Button variant="danger" block onClick={() => setSigning(true)} disabled={busy}>
              Approve anyway
            </Button>
          </div>
        ) : (
          <div className="flex gap-2">
            <Button variant="secondary" size="lg" className="flex-1" onClick={rejectNow} loading={busy}>
              Reject
            </Button>
            <Button size="lg" className="flex-[2]" onClick={() => setSigning(true)} disabled={busy} icon={<Fingerprint className="size-4" />}>
              Approve
            </Button>
          </div>
        )}
      </div>
      {/* Outside the blurred bar: backdrop-filter would become the fixed sheet's containing block. */}
      <ApproveSheet approval={approval} open={signing} onClose={closeSheet} confirmLabel={risky ? 'Approve anyway' : CONFIRM_LABEL[approval.payload.kind]} />
    </>
  );
}
