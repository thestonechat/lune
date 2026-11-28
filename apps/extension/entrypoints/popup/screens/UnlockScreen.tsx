import { motion } from 'motion/react';
import { OrbitMark } from '@/components/ui/Brand';
import { UnlockForm } from '@/components/wallet/UnlockForm';
import { fadeUp, stagger } from '@/lib/motion';

/** Vault exists but is locked: one calm, centered form. */
export function UnlockScreen() {
  return (
    <motion.main variants={stagger} initial="hidden" animate="show" className="flex h-full flex-col px-6 pt-16 pb-6">
      <div className="grid flex-1 grid-cols-1 content-start gap-8">
        <motion.div variants={fadeUp} className="grid grid-cols-1 justify-items-center gap-4 text-center">
          <span className="relative flex size-16 items-center justify-center rounded-full bg-accent-soft text-accent">
            <span aria-hidden className="absolute -inset-3 rounded-full bg-accent/20 blur-2xl" />
            <OrbitMark className="relative size-9" />
          </span>
          <div className="grid grid-cols-1 gap-1.5">
            <h1 className="font-display text-[34px] leading-none tracking-[-0.01em]">Welcome back</h1>
            <p className="text-[13px] text-muted">Unlock Lune to see your wallet.</p>
          </div>
        </motion.div>
        <motion.div variants={fadeUp}>
          <UnlockForm />
        </motion.div>
      </div>
      <motion.p variants={fadeUp} className="mx-auto max-w-[34ch] text-center text-[12px] leading-relaxed text-muted">
        Lune can't reset your password.
      </motion.p>
    </motion.main>
  );
}
