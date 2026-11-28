import type { PairingCreated } from '@lune/core/contracts';
import { RotateCcw } from 'lucide-react';
import { AnimatePresence, motion } from 'motion/react';
import { Button } from '@/components/ui/Button';
import { Callout } from '@/components/ui/Callout';
import { ScreenHeader } from '@/components/ui/ScreenHeader';
import { Skeleton } from '@/components/ui/Skeleton';
import { usePairing } from '@/hooks/usePairing';
import { fadeUp } from '@/lib/motion';
import { useRouter } from '../router';
import { ClaimedView } from './pairing/ClaimedView';
import { CompletedView, ExpiredView } from './pairing/OutcomeViews';
import { PendingView } from './pairing/PendingView';

function LoadingView() {
  return (
    <div className="grid grid-cols-1 justify-items-center gap-4" aria-busy="true">
      <span className="sr-only" role="status">
        Creating a pairing code…
      </span>
      <Skeleton className="mt-1 h-8 w-64 max-w-full" />
      <Skeleton className="h-4 w-56" />
      <Skeleton className="size-[226px] rounded-[20px]" />
      <Skeleton className="h-10 w-full rounded-xl" />
    </div>
  );
}

/** "Add to phone": QR → phone claims with a passkey → owner confirms → the phone is a second owner. */
export function PairingScreen({ initial }: { initial?: PairingCreated }) {
  const back = useRouter((s) => s.back);
  const { created, pairing, status, creating, error, renew } = usePairing(initial);

  const view = (() => {
    if (error && !pairing && !creating)
      return {
        key: 'error',
        node: (
          <div className="grid grid-cols-1 gap-4">
            <Callout tone="danger" title="Couldn't create a pairing code">
              {error.message}
            </Callout>
            <Button block onClick={renew} icon={<RotateCcw className="size-4" />}>
              Try again
            </Button>
          </div>
        ),
      };
    if (!created) return { key: 'loading', node: <LoadingView /> };
    switch (status) {
      case 'pending':
        return { key: `pending:${created.id}`, node: <PendingView created={created} /> };
      case 'claimed':
        return pairing?.device && pairing.approvalId
          ? { key: 'claimed', node: <ClaimedView device={pairing.device} approvalId={pairing.approvalId} onCancel={back} /> }
          : { key: 'loading', node: <LoadingView /> };
      case 'completed':
        return { key: 'completed', node: <CompletedView onDone={back} /> };
      case 'expired':
      case 'rejected':
        return { key: 'expired', node: <ExpiredView rejected={status === 'rejected'} renewing={creating} onRenew={renew} /> };
    }
  })();

  return (
    <>
      <ScreenHeader title="Add to phone" onBack={back} />
      <div className="scrollbar-thin flex-1 overflow-y-auto px-5 pb-5">
        <AnimatePresence mode="wait" initial={false}>
          <motion.div key={view.key} variants={fadeUp} initial="hidden" animate="show" exit="exit" className="h-full">
            {view.node}
          </motion.div>
        </AnimatePresence>
      </div>
    </>
  );
}
