import type { Join } from '@lune/core/contracts';
import { Monitor, Smartphone } from 'lucide-react';
import type { ReactNode } from 'react';
import { Button } from '@/components/ui/Button';
import { Callout } from '@/components/ui/Callout';
import { NewDeviceWarning } from './NewDeviceWarning';
import { Card } from '@lune/ui/chat';
import { useNow } from '@/hooks/useNow';
import { formatCountdown, formatRelativeTime, shortAddress } from '@/lib/format';

const KIND: Record<Join['device']['kind'], string> = { owner_device: 'Browser extension', owner_passkey: 'Phone or browser passkey' };

interface JoinReviewProps {
  join: Join;
  rejecting: boolean;
  rejectError: string | null;
  onApprove: () => void;
  onReject: () => void;
  /** The code ran out while on screen. */
  onRestart: () => void;
}

function Row({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="flex items-center justify-between gap-3">
      <span className="text-[13px] text-muted">{label}</span>
      {children}
    </div>
  );
}

/** Who is asking to join, with the facts to check it against, before anyone gets full control. */
export function JoinReview({ join, rejecting, rejectError, onApprove, onReject, onRestart }: JoinReviewProps) {
  const now = useNow();
  const { device } = join;
  const left = Date.parse(join.expiresAt) - now;
  const expired = left <= 0;

  return (
    <div className="flex h-full flex-col">
      <div className="grid flex-1 content-start gap-4">
        <div className="grid justify-items-center gap-3 pt-2 text-center">
          <span className="flex size-14 items-center justify-center rounded-full bg-accent-soft text-accent [&_svg]:size-6" aria-hidden>
            {device.kind === 'owner_device' ? <Monitor /> : <Smartphone />}
          </span>
          <div className="grid gap-1">
            <h2 className="font-display text-[28px] leading-tight [overflow-wrap:anywhere]">{device.label} wants to join</h2>
            <p className="text-[13px] text-muted">
              {KIND[device.kind]} · asked {formatRelativeTime(join.createdAt, now)}
            </p>
          </div>
        </div>

        <Card className="grid gap-3">
          <Row label="Its key">
            <span className="font-mono text-[13px] text-ink" title={device.publicKey}>
              {shortAddress(device.publicKey, 6)}
            </span>
          </Row>
          <Row label="Code expires in">
            <span className="font-mono tabular text-[13px] text-ink">{formatCountdown(left)}</span>
          </Row>
        </Card>

        {expired ? (
          <Callout tone="danger" title="This code has expired">
            Ask the new device for a new code.
          </Callout>
        ) : (
          <NewDeviceWarning />
        )}
        {rejectError && (
          <p role="alert" className="px-1 text-[12px] text-danger">
            {rejectError}
          </p>
        )}
      </div>

      <div className="grid gap-2 pt-3">
        {expired ? (
          <Button size="lg" block onClick={onRestart} autoFocus>
            Enter another code
          </Button>
        ) : (
          <>
            <Button variant="danger" size="lg" block disabled={rejecting} onClick={onApprove}>
              Approve
            </Button>
            <Button variant="secondary" block loading={rejecting} onClick={onReject}>
              Reject
            </Button>
          </>
        )}
      </div>
    </div>
  );
}
