import { LockKeyhole } from 'lucide-react';
import { motion } from 'motion/react';
import { UnlockForm } from '@/components/wallet/UnlockForm';
import { fadeUp } from '@/lib/motion';

/** The side panel is a wallet surface too: locked means no chat until the password is entered. */
export function LockedPanel() {
  return (
    <motion.div variants={fadeUp} initial="hidden" animate="show" className="flex flex-1 flex-col justify-center gap-6 px-6 pb-12">
      <div className="grid gap-2">
        <span className="mb-2 flex size-11 items-center justify-center rounded-full bg-accent-soft text-accent [&_svg]:size-5" aria-hidden>
          <LockKeyhole />
        </span>
        <h2 className="font-display text-[30px] leading-tight">Lune is locked</h2>
        <p className="text-[13px] text-muted">Unlock to keep talking.</p>
      </div>
      <UnlockForm compact />
    </motion.div>
  );
}
