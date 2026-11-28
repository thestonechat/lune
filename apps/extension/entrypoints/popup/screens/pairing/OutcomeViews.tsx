import { Clock, RotateCcw, ShieldX } from 'lucide-react';
import { motion } from 'motion/react';
import type { ReactNode } from 'react';
import { Button } from '@/components/ui/Button';
import { cn } from '@/components/ui/cn';
import { SuccessCheck } from '@/components/ui/SuccessCheck';
import { spring } from '@/lib/motion';

/** Centered result: visual, serif title, one muted line, and a pinned action. */
export function Outcome({ visual, title, children, action, alert = false }: { visual: ReactNode; title: string; children: ReactNode; action: ReactNode; alert?: boolean }) {
  return (
    <div className="flex h-full flex-col">
      <div role={alert ? 'alert' : 'status'} className="grid flex-1 grid-cols-1 content-center justify-items-center gap-5 pb-8 text-center">
        {visual}
        <div className="grid grid-cols-1 gap-1.5">
          <h2 className="font-display text-[30px] leading-tight text-balance">{title}</h2>
          <p className="mx-auto max-w-[30ch] text-[14px] text-muted">{children}</p>
        </div>
      </div>
      {action}
    </div>
  );
}

export function CompletedView({ onDone }: { onDone: () => void }) {
  return (
    <Outcome
      visual={<SuccessCheck className="size-16" />}
      title="Your phone is now an owner"
      action={
        <Button size="lg" block onClick={onDone} autoFocus>
          Done
        </Button>
      }
    >
      Either device can approve.
    </Outcome>
  );
}

export function ExpiredView({ rejected, renewing, onRenew }: { rejected: boolean; renewing: boolean; onRenew: () => void }) {
  const Icon = rejected ? ShieldX : Clock;
  return (
    <Outcome
      alert={rejected}
      visual={
        <motion.span
          initial={{ scale: 0.7, opacity: 0 }}
          animate={{ scale: 1, opacity: 1 }}
          transition={spring}
          className={cn('inline-flex size-20 items-center justify-center rounded-[24px] border', rejected ? 'border-danger/40 bg-danger/10 text-danger' : 'border-warn/35 bg-warn/10 text-warn')}
        >
          <Icon className="size-9" strokeWidth={1.6} aria-hidden />
        </motion.span>
      }
      title={rejected ? 'This code was cancelled' : 'This code expired'}
      action={
        <Button size="lg" block loading={renewing} onClick={onRenew} icon={<RotateCcw className="size-4" />}>
          New code
        </Button>
      }
    >
      {rejected ? 'Nothing was added.' : 'Make a new one to try again.'}
    </Outcome>
  );
}
