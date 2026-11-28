import { motion } from 'motion/react';
import { Button } from '@/components/ui/Button';
import { SuccessCheck } from '@/components/ui/SuccessCheck';
import { fadeUp, stagger } from '@/lib/motion';
import { StepLayout } from './StepLayout';

export function DoneStep({ onOpen }: { onOpen: () => void }) {
  return (
    <StepLayout
      className="flex flex-col justify-center"
      footer={
        <Button size="lg" block onClick={onOpen} autoFocus>
          Open wallet
        </Button>
      }
    >
      <motion.div variants={stagger} initial="hidden" animate="show" className="grid grid-cols-1 justify-items-center gap-6 text-center" role="status">
        <SuccessCheck className="size-20" />
        <motion.h2 variants={fadeUp} className="font-display text-[34px] leading-[1.05] tracking-[-0.01em] text-balance">
          Your wallet is ready.
        </motion.h2>
      </motion.div>
    </StepLayout>
  );
}
