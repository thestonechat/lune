import type { Approval } from '@lune/core/contracts';
import { ScanSearch } from 'lucide-react';
import { Callout } from '@/components/ui/Callout';
import { Card } from '@lune/ui/chat';
import { ApprovalHero } from '@/components/wallet/ApprovalHero';
import { approvalRisky } from '@/components/wallet/approvalMeta';
import { ApprovalSummary } from '@/components/wallet/ApprovalSummary';
import { BalanceChangeList } from '@/components/wallet/BalanceChangeList';
import { WarningList } from '@/components/wallet/WarningList';
import { ApprovalActions } from './ApprovalActions';
import { ApprovalContext } from './ApprovalContext';
import { NewDeviceWarning } from '../devices/NewDeviceWarning';
import { ManipulationBanner } from './ManipulationBanner';

/** The pending request, top-down: what → red flags → details → simulated result → why/when → decide. */
export function ApprovalReview({ approval, now }: { approval: Approval; now: number }) {
  const simulation = approval.simulation;
  const warnings = simulation?.warnings ?? [];
  const manipulation = warnings.find((w) => w.code === 'possible_manipulation');
  // A failed simulation explains itself in the simulation card; don't say it twice.
  const failure = simulation && !simulation.ok ? warnings.find((w) => w.code === 'would_fail') : undefined;
  const others = warnings.filter((w) => w !== manipulation && w !== failure);
  // A device that asked to join by itself: anyone can ask, so it gets the risky treatment (Reject first).
  const newDevice = approval.payload.kind === 'add_signer' && !!approval.payload.requestedByNewDevice;
  const risky = approvalRisky(approval) || newDevice;

  return (
    <>
      <div className="scrollbar-thin min-h-0 flex-1 overflow-x-hidden overflow-y-auto px-4 pb-5">
        <div className="grid grid-cols-1 gap-3">
          <ApprovalHero payload={approval.payload} risky={risky} />
          {manipulation && <ManipulationBanner why={manipulation.message} />}
          {newDevice && <NewDeviceWarning />}
          <WarningList warnings={others} />

          <Card className="min-w-0">
            <ApprovalSummary payload={approval.payload} />
          </Card>

          {simulation && (
            <Card className="grid min-w-0 grid-cols-1 gap-3">
              <p className="flex items-center gap-1.5 text-[14px] font-medium">
                <ScanSearch aria-hidden className="size-4 shrink-0 text-accent" />
                Simulated on Solana
              </p>
              {simulation.ok ? <BalanceChangeList changes={simulation.changes} /> : <Callout tone="danger" title="Solana would reject this">{failure?.message}</Callout>}
            </Card>
          )}

          <ApprovalContext approval={approval} msLeft={Math.max(0, Date.parse(approval.expiresAt) - now)} />
        </div>
      </div>
      <ApprovalActions approval={approval} risky={risky} />
    </>
  );
}
