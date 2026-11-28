import { ShieldX } from 'lucide-react';
import { AnimatePresence, motion } from 'motion/react';
import { useCallback, useState } from 'react';
import { Button } from '@/components/ui/Button';
import { ScreenHeader } from '@/components/ui/ScreenHeader';
import { SuccessCheck } from '@/components/ui/SuccessCheck';
import { fadeUp } from '@/lib/motion';
import { useRouter } from '../../router';
import { Outcome } from '../pairing/OutcomeViews';
import { JoinApproveSheet } from './JoinApproveSheet';
import { JoinCodeForm } from './JoinCodeForm';
import { JoinReview } from './JoinReview';
import { describeJoinError, useJoinLookup, useRejectJoin } from './useJoinReview';

/** "Add a device": the new device shows a code; this owner device checks who is asking and signs it on (or says no). */
export function AddDeviceScreen() {
  const back = useRouter((s) => s.back);
  const lookup = useJoinLookup();
  const reject = useRejectJoin();
  const [outcome, setOutcome] = useState<'approved' | 'declined' | null>(null);
  const [confirming, setConfirming] = useState(false);
  const close = useCallback(() => setConfirming(false), []);
  const approved = useCallback(() => {
    setConfirming(false);
    setOutcome('approved');
  }, []);

  const { join, code } = lookup;
  const done = (
    <Button size="lg" block onClick={back} autoFocus>
      Done
    </Button>
  );

  const view = (() => {
    if (outcome === 'approved' && join)
      return {
        key: 'approved',
        node: (
          <Outcome visual={<SuccessCheck className="size-16" />} title={`${join.device.label} can now use your wallet`} action={done}>
            Either device can now approve payments.
          </Outcome>
        ),
      };
    if (outcome === 'declined')
      return {
        key: 'declined',
        node: (
          <Outcome
            visual={
              <span className="flex size-14 items-center justify-center rounded-full bg-surface-2 text-muted">
                <ShieldX className="size-6" aria-hidden />
              </span>
            }
            title="Request declined"
            action={done}
          >
            That device can't use your wallet.
          </Outcome>
        ),
      };
    if (join && code)
      return {
        key: `review:${join.id}`,
        node: (
          <JoinReview
            join={join}
            rejecting={reject.isPending}
            rejectError={reject.error ? describeJoinError(reject.error) : null}
            onApprove={() => setConfirming(true)}
            onReject={() => reject.mutate(code, { onSuccess: () => setOutcome('declined') })}
            onRestart={lookup.reset}
          />
        ),
      };
    return { key: 'enter', node: <JoinCodeForm loading={lookup.loading} error={lookup.error} onSubmit={lookup.find} onEdit={lookup.reset} /> };
  })();

  return (
    <>
      <ScreenHeader title="Add a device" onBack={back} />
      <div className="scrollbar-thin flex-1 overflow-y-auto px-5 pb-5">
        <AnimatePresence mode="wait" initial={false}>
          <motion.div key={view.key} variants={fadeUp} initial="hidden" animate="show" exit="exit" className="h-full">
            {view.node}
          </motion.div>
        </AnimatePresence>
      </div>
      {/* Outside the animated view: a fixed sheet inside a transformed parent would be positioned against it. */}
      {join && code && <JoinApproveSheet code={code} label={join.device.label} open={confirming} onClose={close} onApproved={approved} />}
    </>
  );
}
