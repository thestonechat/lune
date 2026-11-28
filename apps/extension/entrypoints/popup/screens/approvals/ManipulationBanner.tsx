import { ShieldAlert } from 'lucide-react';
import { motion } from 'motion/react';
import { WARNING_TITLES } from '@/components/wallet/WarningList';
import { softSpring } from '@/lib/motion';

/** The loudest thing in the popup: the request likely came from a prompt injection, not from you. */
export function ManipulationBanner({ why }: { why: string }) {
  return (
    <div role="alert" className="min-w-0 rounded-card border-2 border-danger/55 bg-danger/12 p-4">
      <motion.span
        aria-hidden
        initial={{ scale: 0.6, opacity: 0 }}
        animate={{ scale: 1, opacity: 1 }}
        transition={softSpring}
        className="flex size-11 items-center justify-center rounded-full bg-danger/20 text-danger"
      >
        <ShieldAlert className="size-6" />
      </motion.span>
      <p className="mt-3 font-display text-[24px] leading-[1.1] text-balance break-words">{WARNING_TITLES.possible_manipulation}</p>
      <p className="mt-2 text-[14px] leading-snug text-pretty break-words text-ink/85">{why}</p>
    </div>
  );
}
