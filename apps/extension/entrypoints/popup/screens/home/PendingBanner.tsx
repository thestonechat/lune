import type { Approval } from '@lune/core/contracts';
import { KeyRound, ShieldAlert } from 'lucide-react';
import { motion } from 'motion/react';
import { cn } from '@/components/ui/cn';
import { approvalLine, approvalSuspicious } from '@/components/wallet/approvalMeta';
import { fadeUp } from '@/lib/motion';
import { useRouter } from '../../router';
import { useBaseMint } from '@/hooks/useAllowance';

/** "Pay Nika · 20 tUSD — Needs your OK" (PWA's pending row). Turns red when one of the waiting requests looks manipulated. */
export function PendingBanner({ pending }: { pending: Approval[] }) {
  const push = useRouter((s) => s.push);
  const base = useBaseMint();
  const suspicious = pending.find(approvalSuspicious);
  const lead = suspicious ?? pending[0];
  if (!lead) return null;

  const more = pending.length - 1;
  const open = () => push(pending.length === 1 ? { name: 'approval', id: lead.id } : { name: 'approvals' });
  const tone = suspicious ? 'text-danger' : 'text-warn';

  return (
    <motion.button
      type="button"
      variants={fadeUp}
      initial="hidden"
      animate="show"
      whileTap={{ scale: 0.98 }}
      onClick={open}
      className={cn(
        'flex min-h-16 w-full items-center gap-3 rounded-card border p-3.5 text-left transition-colors',
        suspicious ? 'border-danger/45 bg-danger/10 hover:bg-danger/14' : 'border-warn/35 bg-warn/10 hover:bg-warn/15',
      )}
    >
      <span aria-hidden className={cn('flex size-10 shrink-0 items-center justify-center rounded-full [&_svg]:size-5', suspicious ? 'bg-danger/18' : 'bg-warn/20', tone)}>
        {suspicious ? <ShieldAlert /> : <KeyRound />}
      </span>
      <span className="min-w-0 flex-1">
        <span className="block truncate text-[15px] leading-5 font-medium text-ink">
          {approvalLine(lead.payload, base)}
        </span>
        <span className={cn('block truncate text-[13px] leading-5', tone)}>
          {suspicious ? 'Looks manipulated' : 'Needs your OK'}
          {more > 0 && <span className="text-muted">{` · +${more} more`}</span>}
        </span>
      </span>
      <span className={cn('shrink-0 text-[14px] font-medium', tone)}>Review</span>
    </motion.button>
  );
}
