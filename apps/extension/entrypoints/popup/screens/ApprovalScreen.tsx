import { useQuery } from '@tanstack/react-query';
import { SearchX } from 'lucide-react';
import { AnimatePresence, motion } from 'motion/react';
import { useEffect } from 'react';
import { Button } from '@/components/ui/Button';
import { EmptyState } from '@/components/ui/EmptyState';
import { ScreenHeader } from '@/components/ui/ScreenHeader';
import { Skeleton } from '@/components/ui/Skeleton';
import { useNow } from '@/hooks/useNow';
import { api } from '@/lib/api/client';
import { fadeUp } from '@/lib/motion';
import { queries } from '@/lib/queries';
import { useRouter } from '../router';
import { ApprovalOutcome } from './approvals/ApprovalOutcome';
import { ApprovalReview } from './approvals/ApprovalReview';

function ReviewSkeleton() {
  return (
    <div className="grid grid-cols-1 justify-items-center gap-3 px-4 pt-6" aria-hidden>
      <Skeleton className="h-7 w-48" />
      <Skeleton className="h-10 w-40" />
      <Skeleton className="h-4 w-32" />
      <Skeleton className="mt-4 h-28 w-full rounded-card" />
      <Skeleton className="h-24 w-full rounded-card" />
    </div>
  );
}

export function ApprovalScreen({ id }: { id: string }) {
  const back = useRouter((s) => s.back);
  const now = useNow();
  const query = useQuery(queries.approval(api, id));
  const approval = query.data;
  // The countdown can beat the server to it; treat a lapsed request as expired right away and re-read.
  const lapsed = approval?.status === 'pending' && Date.parse(approval.expiresAt) <= now;
  const status = lapsed ? 'expired' : approval?.status;
  const { refetch } = query;

  useEffect(() => {
    if (lapsed) void refetch();
  }, [lapsed, refetch]);

  return (
    <>
      <ScreenHeader title={status === 'pending' ? 'Review request' : 'Request'} onBack={back} />
      {query.isError ? (
        <EmptyState icon={<SearchX />} title="Request not found" action={<Button variant="secondary" onClick={back}>Go back</Button>}>
          It may have been withdrawn, or the link is wrong.
        </EmptyState>
      ) : !approval || !status ? (
        <ReviewSkeleton />
      ) : (
        <AnimatePresence mode="wait" initial={false}>
          <motion.div key={status === 'pending' ? 'review' : 'outcome'} variants={fadeUp} initial="hidden" animate="show" exit="exit" className="flex min-h-0 flex-1 flex-col">
            {status === 'pending' ? <ApprovalReview approval={approval} now={now} /> : <ApprovalOutcome approval={approval} status={status} />}
          </motion.div>
        </AnimatePresence>
      )}
    </>
  );
}
