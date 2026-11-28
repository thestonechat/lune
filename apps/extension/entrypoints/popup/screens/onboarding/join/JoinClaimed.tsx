import { Wallet } from 'lucide-react';
import { useCallback, useState } from 'react';
import { Button } from '@/components/ui/Button';
import { Card } from '@lune/ui/chat';
import { Sheet } from '@/components/ui/Sheet';
import type { JoinStarted } from '@/lib/background/join';
import { shortAddress } from '@/lib/format';
import { StepLayout } from '../StepLayout';

interface JoinClaimedProps {
  join: JoinStarted;
  walletName: string | null;
  leaving: boolean;
  leaveError: Error | null;
  /** "Not my wallet": delete this browser's key and start over. */
  onLeave: () => void;
}

/** Onboarding's default name says nothing about whose wallet it is. */
/** The server sends null for a wallet whose owner gave no name. */
const walletTitle = (name: string | null) => (name === null ? 'a Lune wallet' : `${name}'s wallet`);

/** An owner device accepted the code: show whose wallet this is joining while its owner signs. */
export function JoinClaimed({ join, walletName, leaving, leaveError, onLeave }: JoinClaimedProps) {
  const [confirming, setConfirming] = useState(false);
  const close = useCallback(() => setConfirming(false), []);

  return (
    <StepLayout
      footer={
        <Button variant="ghost" block onClick={() => setConfirming(true)}>
          Not my wallet
        </Button>
      }
    >
      <div className="grid justify-items-center gap-4 pt-6 text-center">
        <span className="flex size-14 items-center justify-center rounded-full bg-accent-soft text-accent" aria-hidden>
          <Wallet className="size-6" />
        </span>
        <div className="grid gap-1.5">
          <h2 className="font-display text-[30px] leading-tight [overflow-wrap:anywhere]">Joining {walletTitle(walletName)}</h2>
          <p className="mx-auto max-w-[32ch] text-[13px] text-muted">Your other device accepted the code. It still has to approve this browser.</p>
        </div>

        <Card className="flex w-full items-center justify-between gap-3">
          <span className="text-[13px] text-muted">This browser's key</span>
          <span className="font-mono text-[13px] text-ink" title={join.publicKey}>
            {shortAddress(join.publicKey, 6)}
          </span>
        </Card>

        <p role="status" className="flex items-center gap-2 text-[13px] text-muted">
          <span className="relative flex size-2" aria-hidden>
            <span className="absolute inline-flex size-full animate-ping rounded-full bg-accent opacity-60" />
            <span className="relative inline-flex size-2 rounded-full bg-accent" />
          </span>
          Waiting for approval…
        </p>
      </div>

      <Sheet open={confirming} onClose={close} title="Not your wallet?" description="This browser's key will be deleted and the request cancelled. You can start again.">
        <div className="grid gap-2">
          {leaveError && <p className="text-[12px] text-danger" role="alert">{leaveError.message}</p>}
          <Button variant="danger" size="lg" block loading={leaving} onClick={onLeave}>
            Delete key and start over
          </Button>
          <Button variant="ghost" block disabled={leaving} onClick={close}>
            Keep waiting
          </Button>
        </div>
      </Sheet>
    </StepLayout>
  );
}
