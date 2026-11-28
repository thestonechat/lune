import type { Pairing } from '@lune/core/contracts';
import { useQuery } from '@tanstack/react-query';
import { KeyRound, Smartphone } from 'lucide-react';
import { useCallback, useState } from 'react';
import { Button } from '@/components/ui/Button';
import { Card } from '@lune/ui/chat';
import { ApproveSheet } from '@/components/wallet/ApproveSheet';
import { useDecideApproval } from '@/hooks/useApprovalDecision';
import { api } from '@/lib/api/client';
import { queries } from '@/lib/queries';

interface ClaimedViewProps {
  device: NonNullable<Pairing['device']>;
  approvalId: string;
  onCancel: () => void;
}

/** Hex keys are long; the edges are what people compare. */
const shortKey = (key: string) => (key.length > 20 ? `${key.slice(0, 10)}…${key.slice(-8)}` : key);

/** The phone made its passkey; the owner confirms adding it as a second owner (an owner-signed add_signer). */
export function ClaimedView({ device, approvalId, onCancel }: ClaimedViewProps) {
  const approval = useQuery(queries.approval(api, approvalId));
  const { reject } = useDecideApproval(approvalId);
  const [confirming, setConfirming] = useState(false);
  const close = useCallback(() => setConfirming(false), []);

  const cancel = () => reject.mutate(undefined, { onSettled: onCancel });

  return (
    <div className="flex h-full flex-col">
      <div className="grid flex-1 grid-cols-1 content-start gap-5">
        <div className="grid grid-cols-1 justify-items-center gap-3 pt-2 text-center">
          <span className="flex size-14 items-center justify-center rounded-full bg-accent-soft text-accent">
            <Smartphone className="size-6" aria-hidden />
          </span>
          <div className="grid grid-cols-1 gap-1">
            <h2 className="font-display text-[28px] leading-tight text-balance break-words">{device.label} wants to join</h2>
            <p className="text-[13px] text-muted">It becomes a second owner. Either device can approve.</p>
          </div>
        </div>

        <Card>
          <div className="flex items-center justify-between gap-3">
            <span className="shrink-0 text-[13px] text-muted">Passkey</span>
            <span className="flex min-w-0 items-center gap-1.5 font-mono text-[13px] text-ink" title={device.publicKey}>
              <KeyRound className="size-3.5 shrink-0 text-muted" aria-hidden />
              <span className="truncate">{shortKey(device.publicKey)}</span>
            </span>
          </div>
        </Card>
      </div>

      <div className="grid grid-cols-1 gap-2 pt-3">
        <Button size="lg" block loading={approval.isPending} disabled={!approval.data || reject.isPending} onClick={() => setConfirming(true)}>
          Add as owner
        </Button>
        <Button variant="ghost" block loading={reject.isPending} onClick={cancel}>
          Cancel
        </Button>
      </div>

      {approval.data && <ApproveSheet approval={approval.data} open={confirming} onClose={close} confirmLabel="Add as owner" />}
    </div>
  );
}
