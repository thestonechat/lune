import type { Approval } from '@lune/core/contracts';
import { useQuery } from '@tanstack/react-query';
import { Inbox } from 'lucide-react';
import { motion } from 'motion/react';
import { useEffect } from 'react';
import { Callout } from '@/components/ui/Callout';
import { Eyebrow } from '@/components/ui/Eyebrow';
import { EmptyState } from '@/components/ui/EmptyState';
import { ScreenHeader } from '@/components/ui/ScreenHeader';
import { ActivityListSkeleton } from '@/components/wallet/ActivityList';
import { useNow } from '@/hooks/useNow';
import { api } from '@/lib/api/client';
import { fadeUp, stagger } from '@/lib/motion';
import { queries } from '@/lib/queries';
import { useRouter } from '../router';
import { ApprovalRow } from './approvals/ApprovalRow';

const newestFirst = (a: Approval, b: Approval) => Date.parse(b.createdAt) - Date.parse(a.createdAt);

function Group({ label, approvals, now }: { label: string; approvals: Approval[]; now: number }) {
  const push = useRouter((s) => s.push);
  if (!approvals.length) return null;
  return (
    <section className="min-w-0">
      <Eyebrow className="mb-2 block px-1">{label}</Eyebrow>
      <motion.ul aria-label={label} variants={stagger} initial="hidden" animate="show" className="divide-y divide-line overflow-hidden rounded-card border border-line bg-surface">
        {approvals.map((approval) => (
          <motion.li key={approval.id} variants={fadeUp}>
            <ApprovalRow approval={approval} now={now} onOpen={() => push({ name: 'approval', id: approval.id })} />
          </motion.li>
        ))}
      </motion.ul>
    </section>
  );
}

export function ApprovalsScreen() {
  const back = useRouter((s) => s.back);
  const now = useNow();
  const approvals = useQuery(queries.approvals(api));
  const all = [...(approvals.data ?? [])].sort(newestFirst);
  const pending = all.filter((a) => a.status === 'pending');
  const history = all.filter((a) => a.status !== 'pending');
  const lapsed = pending.some((a) => Date.parse(a.expiresAt) <= now);
  const { refetch } = approvals;

  // A countdown hit zero: the server marks it expired on the next read.
  useEffect(() => {
    if (lapsed) void refetch();
  }, [lapsed, refetch]);

  return (
    <>
      <ScreenHeader title="Approvals" onBack={back} />
      <div className="scrollbar-thin flex-1 overflow-x-hidden overflow-y-auto px-4 pb-6">
        {approvals.isError ? (
          <Callout tone="danger" title="Couldn't load approvals">
            {approvals.error.message}
          </Callout>
        ) : approvals.isPending ? (
          <ActivityListSkeleton rows={3} />
        ) : all.length === 0 ? (
          <EmptyState icon={<Inbox />} title="Nothing to approve">
            Requests that need your OK wait here.
          </EmptyState>
        ) : (
          <div className="grid grid-cols-1 gap-5">
            <Group label="Waiting" approvals={pending} now={now} />
            <Group label="History" approvals={history} now={now} />
          </div>
        )}
      </div>
    </>
  );
}
