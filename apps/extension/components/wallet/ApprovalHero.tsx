import { formatUnits, type ApprovalPayload } from '@lune/core/contracts';
import { formatQuantity } from '@lune/ui/wallet';
import { ShieldAlert } from 'lucide-react';
import { motion } from 'motion/react';
import { cadence } from '@/components/agent/describe';
import { cn } from '@/components/ui/cn';
import { formatMoney } from '@/lib/format';
import { fadeUp, stagger } from '@/lib/motion';
import { approvalAmount, approvalTitle } from './approvalMeta';
import { useBaseMint } from '@/hooks/useAllowance';

/** A few words under the amount saying what happens to it. */
function caption(payload: ApprovalPayload): { text: string; mono: boolean } | null {
  switch (payload.kind) {
    case 'payment':
      return { text: `to ${payload.to.name ?? "an address you haven't saved"}`, mono: false };
    case 'swap':
      return { text: `for ≈ ${formatMoney(payload.buy)}`, mono: true };
    case 'update_allowance':
      return { text: cadence(payload.periodSeconds), mono: true };
    case 'create_rule':
      return { text: 'per run', mono: true };
    default:
      return null;
  }
}

/** Top of an approval: plain serif title, the big amount, one caption. Long numbers shrink, then wrap; never spill. */
export function ApprovalHero({ payload, risky = false }: { payload: ApprovalPayload; risky?: boolean }) {
  const amount = approvalAmount(payload);
  const base = useBaseMint();
  const value = amount && formatQuantity(Number(formatUnits(amount.amount, amount.token.decimals)), amount.token.symbol);
  const under = caption(payload);
  return (
    <motion.section variants={stagger} initial="hidden" animate="show" className="flex min-w-0 flex-col items-center px-2 pt-4 pb-2 text-center">
      {risky && (
        <motion.p variants={fadeUp} className="mb-2 inline-flex items-center gap-1.5 text-[13px] font-medium text-danger">
          <ShieldAlert aria-hidden className="size-4" />
          Check carefully
        </motion.p>
      )}
      <motion.h2 variants={fadeUp} className="max-w-full font-display text-[28px] leading-tight tracking-[-0.01em] text-balance break-words">
        {approvalTitle(payload, base)}
      </motion.h2>
      {amount && value && (
        <motion.p variants={fadeUp} className="mt-2 flex max-w-full flex-wrap items-baseline justify-center gap-x-1.5 leading-none">
          <span className={cn('min-w-0 font-display tracking-[-0.01em] tabular [overflow-wrap:anywhere]', value.length > 11 ? 'text-[32px]' : 'text-[40px]')}>{value}</span>
          <span className="min-w-0 font-mono text-[15px] text-muted [overflow-wrap:anywhere]">{amount.token.symbol}</span>
        </motion.p>
      )}
      {under && (
        <motion.p variants={fadeUp} className={cn('mt-2 max-w-full text-muted text-balance [overflow-wrap:anywhere]', under.mono ? 'font-mono text-[13px]' : 'text-[15px]')}>
          {under.text}
        </motion.p>
      )}
    </motion.section>
  );
}
