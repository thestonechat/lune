import { formatUnits, type Allowance } from '@lune/core/contracts';
import { Fingerprint } from 'lucide-react';
import { AnimatePresence, motion } from 'motion/react';
import { useState, type FormEvent } from 'react';
import { Button } from '@/components/ui/Button';
import { Callout } from '@/components/ui/Callout';
import { Sheet } from '@/components/ui/Sheet';
import { SuccessCheck } from '@/components/ui/SuccessCheck';
import { PasswordField } from '@/components/ui/TextField';
import { useUpdateAllowance } from '@/hooks/useAllowance';
import { MessageError } from '@/lib/messaging';
import { fadeUp } from '@/lib/motion';
import { AllowancePicker } from './AllowancePicker';
import { allowanceBaseUnits, DEFAULT_ALLOWANCE, formatAllowance } from './allowanceAmount';

interface AllowanceSheetProps {
  /** Current limit; null = none set yet. */
  allowance: Allowance | null;
  open: boolean;
  onClose: () => void;
}

export function AllowanceSheet({ allowance, open, onClose }: AllowanceSheetProps) {
  return (
    <Sheet open={open} onClose={onClose} title={allowance ? "Change agent's daily limit" : "Set agent's daily limit"}>
      <AllowanceForm allowance={allowance} onClose={onClose} />
    </Sheet>
  );
}

/** Mounted only while the sheet is open, so every visit starts fresh. */
function AllowanceForm({ allowance, onClose }: { allowance: Allowance | null; onClose: () => void }) {
  const current = allowance && formatUnits(allowance.periodLimit, allowance.token.decimals);
  const [value, setValue] = useState(current ?? DEFAULT_ALLOWANCE);
  const [password, setPassword] = useState('');
  const update = useUpdateAllowance();

  const periodLimit = allowanceBaseUnits(value);
  const unchanged = periodLimit === allowance?.periodLimit;
  const raising = periodLimit !== null && !!allowance && BigInt(periodLimit) > BigInt(allowance.periodLimit);
  const error = update.error instanceof MessageError && update.error.code === 'wrong_password' ? 'That password is not right.' : (update.error?.message ?? null);

  const submit = (e: FormEvent) => {
    e.preventDefault();
    if (!periodLimit || unchanged || !password) return;
    update.mutate({ periodLimit, password }, { onSettled: () => setPassword('') });
  };

  return (
    <AnimatePresence mode="wait" initial={false}>
      {update.isSuccess ? (
        <motion.div key="done" variants={fadeUp} initial="hidden" animate="show" className="grid grid-cols-1 justify-items-center gap-3 pt-2 text-center" role="status">
          <SuccessCheck />
          <p className="text-[15px] font-semibold">Limit updated to {formatAllowance(Number(value))} a day</p>
          <Button variant="secondary" size="lg" block onClick={onClose} autoFocus className="mt-2">
            Done
          </Button>
        </motion.div>
      ) : (
        <motion.form key="form" variants={fadeUp} initial="hidden" animate="show" exit="exit" onSubmit={submit} className="grid grid-cols-1 gap-3" noValidate>
          <AllowancePicker value={value} onChange={setValue} />
          {raising && (
            <Callout tone="warning">
              Lune could send up to {formatAllowance(Number(value))} a day without asking — up from {formatAllowance(Number(current))}.
            </Callout>
          )}
          <PasswordField label="Password" hideLabel autoComplete="current-password" placeholder="Your Lune password" value={password} onChange={(e) => setPassword(e.target.value)} error={error} />
          <Button type="submit" size="lg" block loading={update.isPending} disabled={!periodLimit || unchanged || !password} icon={<Fingerprint className="size-4" />}>
            {update.isPending ? 'Saving…' : 'Save'}
          </Button>
        </motion.form>
      )}
    </AnimatePresence>
  );
}
