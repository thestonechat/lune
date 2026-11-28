import { RotateCcw, ShieldX, TimerOff } from 'lucide-react';
import type { ReactNode } from 'react';
import { Button } from '@/components/ui/Button';
import { Callout } from '@/components/ui/Callout';
import { Spinner } from '@/components/ui/Spinner';
import { SuccessCheck } from '@/components/ui/SuccessCheck';
import { useNow } from '@/hooks/useNow';
import { MessageError, type ErrorCode } from '@/lib/messaging';
import { Outcome } from '../../pairing/OutcomeViews';
import { StepHeading, StepLayout } from '../StepLayout';
import { JoinClaimed } from './JoinClaimed';
import { JoinWaiting } from './JoinWaiting';
import type { JoinState } from './useJoin';

interface JoinStepProps {
  join: JoinState;
  /** Back to the password step; absent when the popup resumed straight into the join. */
  onBack?: () => void;
  onFinished: () => void;
  /** After "Not my wallet": the key is gone, start onboarding over. */
  onRestart: () => void;
}

const START_ERRORS: Partial<Record<ErrorCode, { title: string; body: string }>> = {
  wrong_password: { title: 'That password is not right', body: 'Use the password you set on this browser before.' },
  conflict: { title: 'This browser already has a wallet', body: 'Its key already belongs to a Lune wallet. Open it instead.' },
  rate_limited: { title: 'Too many tries', body: 'Wait a minute, then try again.' },
  expired: { title: 'That took too long', body: 'Try again for a fresh code.' },
};

const OutcomeIcon = ({ children }: { children: ReactNode }) => (
  <span className="flex size-14 items-center justify-center rounded-full bg-surface-2 text-muted [&_svg]:size-6" aria-hidden>
    {children}
  </span>
);

/** "I already have Lune": show the code until an owner device lets this browser in. */
export function JoinStep({ join, onBack, onFinished, onRestart }: JoinStepProps) {
  const now = useNow();
  const { started, phase, error } = join;
  const left = started ? Date.parse(started.expiresAt) - now : 0;
  // The server says "expired" on its next poll; don't show a dead code until then.
  const expired = phase === 'expired' || (phase === 'pending' && left <= 0);
  const renew = () => join.start();

  if (phase === 'starting')
    return (
      <div className="grid h-full content-center justify-items-center gap-3 pb-12 text-muted">
        <Spinner className="size-6" />
        <p role="status" className="text-[13px]">
          Setting up this browser…
        </p>
      </div>
    );

  if (phase === 'error') {
    const code = error instanceof MessageError ? error.code : 'failed';
    const known = START_ERRORS[code];
    return (
      <StepLayout
        footer={
          code === 'wrong_password' && onBack ? (
            <Button size="lg" block onClick={onBack}>
              Enter password again
            </Button>
          ) : code === 'conflict' ? (
            <Button size="lg" block onClick={onFinished}>
              Open wallet
            </Button>
          ) : (
            <>
              <Button size="lg" block onClick={join.retry} icon={<RotateCcw className="size-4" />}>
                Try again
              </Button>
              {onBack && (
                <Button variant="ghost" block onClick={onBack}>
                  Back
                </Button>
              )}
            </>
          )
        }
      >
        <StepHeading title="Couldn't get a code" focusOnMount>
          Nothing is lost. Trying again picks up where it stopped.
        </StepHeading>
        <Callout tone="danger" title={known?.title ?? 'Something went wrong'}>
          {known?.body ?? error?.message ?? 'Please try again.'}
        </Callout>
      </StepLayout>
    );
  }

  if (started && phase === 'claimed')
    return <JoinClaimed join={started} walletName={join.walletName} leaving={join.leaving} leaveError={join.leaveError} onLeave={() => join.leave(onRestart)} />;
  if (started && phase === 'pending' && !expired) return <JoinWaiting join={started} left={left} />;

  const outcome =
    phase === 'completed' ? (
      <Outcome
        visual={<SuccessCheck className="size-16" />}
        title="You're in"
        action={
          <Button size="lg" block onClick={onFinished} autoFocus>
            Open wallet
          </Button>
        }
      >
        This browser can now use your wallet.
      </Outcome>
    ) : (
      <Outcome
        visual={<OutcomeIcon>{expired ? <TimerOff /> : <ShieldX />}</OutcomeIcon>}
        title={expired ? 'Code expired' : join.cancelled ? 'Request withdrawn' : 'Request declined'}
        action={
          <Button size="lg" block onClick={renew} icon={<RotateCcw className="size-4" />}>
            {expired ? 'New code' : 'Try again'}
          </Button>
        }
      >
        {expired
          ? 'Codes work once and only for a few minutes, so nobody else can use them.'
          : join.cancelled
            ? 'This browser withdrew its request. Ask again if you still want to join.'
            : 'Your other device said no. If that was a mistake, ask again.'}
      </Outcome>
    );

  return <div className="h-full px-5 pb-5">{outcome}</div>;
}
