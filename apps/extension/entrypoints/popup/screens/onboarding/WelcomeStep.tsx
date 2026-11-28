import { ArrowRight, HandCoins, KeyRound, ShieldCheck } from 'lucide-react';
import { motion } from 'motion/react';
import type { ReactNode } from 'react';
import { OrbitMark, Wordmark } from '@/components/ui/Brand';
import { Button } from '@/components/ui/Button';
import { TextField } from '@/components/ui/TextField';
import { fadeUp, stagger } from '@/lib/motion';
import { StepLayout } from './StepLayout';

const TRUST: { icon: ReactNode; text: string }[] = [
  { icon: <HandCoins />, text: 'Lune gets a daily limit, not your keys' },
  { icon: <ShieldCheck />, text: "It only pays people you've saved" },
  { icon: <KeyRound />, text: 'Your key stays on this device' },
];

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
      <motion.div variants={stagger} initial="hidden" animate="show" className="grid grid-cols-1 gap-6">
        <motion.div variants={fadeUp} className="grid grid-cols-1 justify-items-start gap-3 pt-2">
          <span className="relative inline-flex size-11">
            <span aria-hidden className="absolute -inset-3 rounded-full bg-accent/20 blur-2xl" />
            <OrbitMark className="relative size-11 text-accent" />
          </span>
          <h2 className="sr-only">Welcome to Lune</h2>
          <Wordmark className="text-[64px]!" />
          <p className="font-display text-[26px] leading-[1.12] text-balance text-ink">The wallet you can safely hand to an AI.</p>
        </motion.div>

        <motion.ul variants={stagger} className="grid grid-cols-1 gap-3.5">
          {TRUST.map(({ icon, text }) => (
            <motion.li key={text} variants={fadeUp} className="flex items-center gap-3">
              <span className="flex size-9 shrink-0 items-center justify-center rounded-full bg-accent-soft text-accent [&_svg]:size-4" aria-hidden>
                {icon}
              </span>
              <span className="min-w-0 text-[15px] leading-snug font-medium">{text}</span>
            </motion.li>
          ))}
        </motion.ul>

        <motion.div variants={fadeUp}>
          <TextField label="What should Lune call you?" placeholder="You" maxLength={64} autoComplete="given-name" value={name} onChange={(e) => onNameChange(e.target.value)} />
        </motion.div>
      </motion.div>
    </StepLayout>
  );
}
