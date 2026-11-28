import { Check, RotateCcw } from 'lucide-react';
import { motion } from 'motion/react';
import { useEffect, useState } from 'react';
import { Button } from '@/components/ui/Button';
import { Callout } from '@/components/ui/Callout';
import { cn } from '@/components/ui/cn';
import { Spinner } from '@/components/ui/Spinner';
import { MessageError } from '@/lib/messaging';
import { fadeUp, spring } from '@/lib/motion';
import { StepHeading, StepLayout } from './StepLayout';

const STAGES = ['Generating your key on this device', 'Creating your smart account', "Setting the agent's daily limit"] as const;
/** Pace of the checklist while the background works; it never claims the last stage until the call resolves. */
const STAGE_MS = 1300;
const FINISH_STAGE_MS = 260;
const SETTLE_MS = 700;

interface CreatingStepProps {
  status: 'pending' | 'success' | 'error';
  error: Error | null;
  onRetry: () => void;
  onBack: () => void;
  onComplete: () => void;
}

export function CreatingStep({ status, error, onRetry, onBack, onComplete }: CreatingStepProps) {
  /** Index of the stage in progress; STAGES.length = all done. */
  const [stage, setStage] = useState(0);

  useEffect(() => {
    if (status === 'error') return;
    if (status === 'success' && stage >= STAGES.length) {
      const t = setTimeout(onComplete, SETTLE_MS);
      return () => clearTimeout(t);
    }
    if (status === 'pending' && stage >= STAGES.length - 1) return;
    const t = setTimeout(() => setStage((s) => s + 1), status === 'success' ? FINISH_STAGE_MS : STAGE_MS);
    return () => clearTimeout(t);
  }, [status, stage, onComplete]);

  const retry = () => {
    setStage(0);
    onRetry();
  };

  const wrongPassword = error instanceof MessageError && error.code === 'wrong_password';
  const failed = status === 'error';

  return (
    <StepLayout
      footer={
        !failed ? null : wrongPassword ? (
          <Button size="lg" block onClick={onBack}>
            Enter password again
          </Button>
        ) : (
          <>
            <Button size="lg" block onClick={retry} icon={<RotateCcw className="size-4" />}>
              Try again
            </Button>
            <Button variant="ghost" block onClick={onBack}>
              Back
            </Button>
          </>
        )
      }
    >
      <StepHeading title={failed ? 'Setup paused' : 'Setting up your wallet'} focusOnMount>
        {failed ? 'Nothing is lost. Try again to pick up where it stopped.' : 'Keep this window open.'}
      </StepHeading>

      <ol className="grid grid-cols-1 gap-1">
        {STAGES.map((label, i) => {
          const done = i < stage;
          const active = i === stage && !failed;
          return (
            <li key={label} className="flex items-center gap-3 py-2">
              <span
                className={cn(
                  'flex size-7 shrink-0 items-center justify-center rounded-full border transition-colors duration-200',
                  done ? 'border-ok/30 bg-ok/12 text-ok' : active ? 'border-accent/30 bg-accent-soft text-accent' : 'border-line text-muted',
                )}
                aria-hidden
              >
                {done ? (
                  <motion.span initial={{ scale: 0.4, opacity: 0 }} animate={{ scale: 1, opacity: 1 }} transition={spring}>
                    <Check className="size-3.5" strokeWidth={3} />
                  </motion.span>
                ) : active ? (
                  <Spinner className="size-3.5" />
                ) : (
                  <span className="size-1.5 rounded-full bg-line" />
                )}
              </span>
              <span className={cn('min-w-0 text-[14px] transition-colors duration-200', done || active ? 'text-ink' : 'text-muted')}>
                {label}
                <span className="sr-only">{done ? ' — done' : active ? ' — in progress' : ''}</span>
              </span>
            </li>
          );
        })}
      </ol>

      <p className="sr-only" aria-live="polite">
        {failed ? 'Setup paused.' : stage >= STAGES.length ? 'Your wallet is ready.' : `${STAGES[stage]}…`}
      </p>

      {failed && (
        <motion.div variants={fadeUp} initial="hidden" animate="show" className="mt-4">
          <Callout tone="danger" title={wrongPassword ? 'That password is not right' : "Couldn't finish setup"}>
            {wrongPassword ? 'Use the password you chose when you created your key.' : (error?.message ?? 'Something went wrong.')}
          </Callout>
        </motion.div>
      )}
    </StepLayout>
  );
}
