import { ShieldCheck, Zap } from 'lucide-react';
import { motion } from 'motion/react';
import { useState, type ReactNode } from 'react';
import { TokenAmount } from '@/components/ui/AmountDisplay';
import { Button } from '@/components/ui/Button';
import { Card } from '@lune/ui/chat';
import { PasswordField } from '@/components/ui/TextField';
import { spring } from '@/lib/motion';
import { AllowancePicker } from '@/components/allowance/AllowancePicker';
import { ALLOWANCE_SYMBOL, allowanceError } from '@/components/allowance/allowanceAmount';
import { StepHeading, StepLayout } from './StepLayout';

const AMOUNT = new Intl.NumberFormat('en-US', { maximumFractionDigits: 2 });

function PolicyRow({ icon, title, body }: { icon: ReactNode; title: string; body: string }) {
  return (
    <div className="flex gap-3">
      <span className="mt-0.5 shrink-0 text-accent [&_svg]:size-[18px]" aria-hidden>
        {icon}
      </span>
      <div className="min-w-0">
        <p className="text-[14px] leading-snug font-medium">{title}</p>
        <p className="mt-0.5 text-[13px] leading-snug text-muted">{body}</p>
      </div>
    </div>
  );
}

interface AllowanceStepProps {
  value: string;
  onChange: (value: string) => void;
  /** Resume mode: the key exists but the wallet was never created, so wallet.setup needs the password again. */
  askPassword: boolean;
  onSubmit: (password: string | null) => void;
}

export function AllowanceStep({ value, onChange, askPassword, onSubmit }: AllowanceStepProps) {
  const [shown, setShown] = useState(() => Number(value) || 0);
  const [password, setPassword] = useState('');
  const [submitted, setSubmitted] = useState(false);

  const change = (next: string) => {
    onChange(next);
    if (!allowanceError(next)) setShown(Number(next));
  };

  const submit = () => {
    setSubmitted(true);
    if (allowanceError(value) || (askPassword && !password)) return;
    onSubmit(askPassword ? password : null);
  };

  return (
    <StepLayout
      onSubmit={submit}
      footer={
        <Button type="submit" size="lg" block disabled={askPassword && !password}>
          {askPassword ? 'Finish setup' : 'Create wallet'}
        </Button>
      }
    >
      <StepHeading title="Set the agent's daily limit" focusOnMount={!askPassword}>
        Lune can spend up to this much a day without asking.
      </StepHeading>
      <div className="grid grid-cols-1 gap-4">
        <div className="flex min-h-12 items-end justify-center" aria-live="polite">
          <motion.span key={shown} initial={{ opacity: 0, y: 6 }} animate={{ opacity: 1, y: 0 }} transition={spring}>
            <TokenAmount value={AMOUNT.format(shown)} symbol={`${ALLOWANCE_SYMBOL} / day`} size="md" />
          </motion.span>
        </div>

        <AllowancePicker value={value} onChange={change} showError={submitted} />

        <div className="grid grid-cols-1 gap-2">
          <Card className="grid grid-cols-1 gap-3.5">
            <PolicyRow icon={<Zap />} title="No prompts" body="Paying saved contacts and running your rules." />
            <PolicyRow icon={<ShieldCheck />} title="Your OK for everything else" body="New people, swaps, anything over the limit." />
          </Card>
          <p className="px-1 text-[13px] text-muted">You can change it any time.</p>
        </div>

        {askPassword && (
          <PasswordField
            label="Your password"
            hint="Your key is already on this device."
            autoComplete="current-password"
            autoFocus
            value={password}
            onChange={(e) => setPassword(e.target.value)}
          />
        )}
      </div>
    </StepLayout>
  );
}
