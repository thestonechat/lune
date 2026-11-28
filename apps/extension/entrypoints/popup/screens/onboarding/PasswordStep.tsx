import { ArrowRight } from 'lucide-react';
import { useMemo, useState } from 'react';
import { Button } from '@/components/ui/Button';
import { Callout } from '@/components/ui/Callout';
import { PasswordField } from '@/components/ui/TextField';
import { MIN_PASSWORD_LENGTH, scorePassword } from './passwordStrength';
import { StepHeading, StepLayout } from './StepLayout';
import { StrengthMeter } from './StrengthMeter';

interface PasswordStepProps {
  /** Kept by the parent so Back → Next doesn't make people retype a confirmed password. */
  initial: string;
  onNext: (password: string) => void;
}

export function PasswordStep({ initial, onNext }: PasswordStepProps) {
  const [password, setPassword] = useState(initial);
  const [confirm, setConfirm] = useState(initial);
  const [confirmTouched, setConfirmTouched] = useState(false);
  const [submitted, setSubmitted] = useState(false);
  const strength = useMemo(() => scorePassword(password), [password]);

  const tooShort = password.length < MIN_PASSWORD_LENGTH;
  const mismatch = confirm !== password;
  const passwordError = submitted && tooShort ? `Use at least ${MIN_PASSWORD_LENGTH} characters.` : null;
  const confirmError = (submitted || (confirmTouched && confirm !== '')) && mismatch ? (confirm ? "Those passwords don't match." : 'Type your password once more.') : null;

  const submit = () => {
    setSubmitted(true);
    if (!tooShort && !mismatch) onNext(password);
  };

  return (
    <StepLayout
      onSubmit={submit}
      footer={
        <Button type="submit" size="lg" block disabled={!password} icon={<ArrowRight className="size-4" />} className="flex-row-reverse">
          Continue
        </Button>
      }
    >
      <StepHeading title="Lock it with a password">
        To unlock Lune and approve payments.
      </StepHeading>
      <div className="grid grid-cols-1 gap-4">
        <PasswordField
          label="Password"
          autoComplete="new-password"
          autoFocus
          value={password}
          onChange={(e) => setPassword(e.target.value)}
          error={passwordError}
          hint={password ? <StrengthMeter strength={strength} /> : `At least ${MIN_PASSWORD_LENGTH} characters.`}
        />
        <PasswordField
          label="Confirm password"
          autoComplete="new-password"
          value={confirm}
          onChange={(e) => setConfirm(e.target.value)}
          onBlur={() => setConfirmTouched(true)}
          error={confirmError}
        />
        <Callout title="Lune can't reset this">Only this password opens your key.</Callout>
      </div>
    </StepLayout>
  );
}
