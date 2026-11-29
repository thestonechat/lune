import { motion } from 'motion/react';
import { OrbitMark } from '@/components/ui/Brand';
import { fadeUp, stagger } from '@/lib/motion';
import { Suggestions, type Suggestion } from './Suggestions';

/** Empty conversation: serif greeting + a few ways in. */
export function ChatWelcome({ suggestions, onPick, disabled }: { suggestions: Suggestion[]; onPick: (text: string) => void; disabled?: boolean }) {
  return (
    <div className="relative flex min-h-0 flex-1 flex-col justify-center overflow-y-auto px-5 pt-6 pb-8 scrollbar-thin">
      <div aria-hidden className="pointer-events-none absolute inset-x-0 top-0 h-72 bg-[radial-gradient(90%_100%_at_50%_0%,var(--color-bg-dusk)_0%,transparent_70%)] opacity-60" />
      <motion.div className="relative mx-auto grid w-full max-w-[560px] gap-6" variants={stagger} initial="hidden" animate="show">
        <motion.div variants={fadeUp} className="grid gap-3">
          <OrbitMark className="size-9 text-accent" />
          <h2 className="font-display text-[34px] leading-[1.05] tracking-[-0.01em] text-balance">What would you like to understand?</h2>
          <p className="max-w-[36ch] text-[13px] text-muted">
            I explain market moves with sources, show what a transaction really does before you sign, and pay your contacts inside the limit you set.
          </p>
        </motion.div>
        <motion.div variants={fadeUp}>
          <Suggestions items={suggestions} onPick={onPick} disabled={disabled} />
        </motion.div>
      </motion.div>
    </div>
  );
}
