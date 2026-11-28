import { motion } from 'motion/react';
import { spring } from '@/lib/motion';

/** Segmented progress: done + current segments fill in accent. */
export function StepIndicator({ current, total }: { current: number; total: number }) {
  return (
    <div role="progressbar" aria-label="Setup progress" aria-valuemin={1} aria-valuemax={total} aria-valuenow={current + 1} aria-valuetext={`Step ${current + 1} of ${total}`} className="flex gap-1.5">
      {Array.from({ length: total }, (_, i) => (
        <span key={i} className="h-1 w-7 overflow-hidden rounded-full bg-line">
          <motion.span className="block h-full origin-left rounded-full bg-accent" initial={false} animate={{ scaleX: i <= current ? 1 : 0 }} transition={spring} />
        </span>
      ))}
    </div>
  );
}
