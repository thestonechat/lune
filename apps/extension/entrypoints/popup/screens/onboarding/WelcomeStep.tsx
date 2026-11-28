import { ArrowRight } from 'lucide-react';
import { motion } from 'motion/react';
import { OrbitMark, Wordmark } from '@/components/ui/Brand';
import { Button } from '@/components/ui/Button';
import { TextField } from '@/components/ui/TextField';
import { fadeUp, stagger } from '@/lib/motion';
import { StepLayout } from './StepLayout';

interface WelcomeStepProps {
  name: string;
  onNameChange: (name: string) => void;
  onNext: () => void;
  /** "I already have Lune": join an existing wallet from this browser. */
  onJoin: () => void;
}

export function WelcomeStep({ name, onNameChange, onNext, onJoin }: WelcomeStepProps) {
  return (
    <StepLayout
      onSubmit={onNext}
      footer={
        <>
          <Button type="submit" size="lg" block icon={<ArrowRight className="size-4" />} className="flex-row-reverse">
            Create wallet
          </Button>
          <Button variant="ghost" block onClick={onJoin}>
            I already have Lune
          </Button>
        </>
      }
    >
      <motion.div variants={stagger} initial="hidden" animate="show" className="flex min-h-full flex-col justify-between gap-8">
        <motion.div variants={fadeUp} className="grid grid-cols-1 justify-items-start gap-3 pt-6">
          <span className="relative inline-flex size-11">
            <span aria-hidden className="absolute -inset-3 rounded-full bg-accent/20 blur-2xl" />
            <OrbitMark className="relative size-11 text-accent" />
          </span>
          <h2 className="sr-only">Welcome to Lune</h2>
          <Wordmark className="text-[64px]!" />
          <p className="font-display text-[26px] leading-[1.12] text-balance text-ink">The wallet you can safely hand to an AI.</p>
        </motion.div>

        <motion.div variants={fadeUp}>
          <TextField label="What should Lune call you?" placeholder="You" maxLength={64} autoComplete="given-name" value={name} onChange={(e) => onNameChange(e.target.value)} />
        </motion.div>
      </motion.div>
    </StepLayout>
  );
}
