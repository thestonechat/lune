import { formatUnits, type Allowance } from '@lune/core/contracts';
import { Fingerprint } from 'lucide-react';
import { AnimatePresence, motion } from 'motion/react';
import { useState, type FormEvent } from 'react';
import { Button } from '@/components/ui/Button';
import { Callout } from '@/components/ui/Callout';
import { Sheet } from '@/components/ui/Sheet';
import { SuccessCheck } from '@/components/ui/SuccessCheck';
import { OwnerProofField } from '@/components/wallet/OwnerProofField';
import { useUpdateAllowance } from '@/hooks/useAllowance';
import { useOwnerProof } from '@/hooks/useOwnerProof';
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
  const proof = useOwnerProof();
  const update = useUpdateAllowance();

  const periodLimit = allowanceBaseUnits(value);
  const unchanged = periodLimit === allowance?.periodLimit;
  const raising = periodLimit !== null && !!allowance && BigInt(periodLimit) > BigInt(allowance.periodLimit);
  const wrong = update.error instanceof MessageError && update.error.code === 'wrong_password';

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    if (!periodLimit || unchanged) return;
    const given = await proof.get();
    if (given) update.mutate({ periodLimit, proof: given }, { onSettled: proof.clear });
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
        <motion.form key="form" variants={fadeUp} initial="hidden" animate="show" exit="exit" onSubmit={(e) => void submit(e)} className="grid grid-cols-1 gap-3" noValidate>
          <AllowancePicker value={value} onChange={setValue} />
          {raising && (
            <Callout tone="warning">
              Lune could send up to {formatAllowance(Number(value))} a day without asking — up from {formatAllowance(Number(current))}.
            </Callout>
          )}
          {update.error && !wrong && (
            <Callout tone="danger" title="Limit not changed">
              {update.error.message}
            </Callout>
          )}
          <OwnerProofField proof={proof} error={wrong ? 'That password is not right.' : null} />
          <Button type="submit" size="lg" block loading={update.isPending} disabled={!periodLimit || unchanged || !proof.ready} icon={<Fingerprint className="size-4" />}>
            {update.isPending ? 'Saving…' : 'Save'}
          </Button>
        </motion.form>
      )}
    </AnimatePresence>
  );
}
