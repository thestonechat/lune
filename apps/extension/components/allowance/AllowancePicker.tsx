import { motion } from 'motion/react';
import { useState } from 'react';
import { TextField } from '@/components/ui/TextField';
import { fadeUp } from '@/lib/motion';
import { ALLOWANCE_PRESETS, ALLOWANCE_SYMBOL, allowanceError } from './allowanceAmount';
import { SegmentedControl, type SegmentOption } from '@/components/ui/SegmentedControl';

type Choice = (typeof ALLOWANCE_PRESETS)[number] | 'custom';

const OPTIONS: SegmentOption<Choice>[] = [...ALLOWANCE_PRESETS.map((p) => ({ value: p, label: `${p} ${ALLOWANCE_SYMBOL}` })), { value: 'custom', label: 'Custom' }];
const isPreset = (text: string): text is (typeof ALLOWANCE_PRESETS)[number] => (ALLOWANCE_PRESETS as readonly string[]).includes(text);

interface AllowancePickerProps {
  /** Amount as typed ("50", "12.5"). */
  value: string;
  onChange: (value: string) => void;
  /** Show the validation message even before the user has typed (after a submit attempt). */
  showError?: boolean;
}

/** Daily limit presets + a custom amount. Shared by onboarding and Settings. */
export function AllowancePicker({ value, onChange, showError = false }: AllowancePickerProps) {
  const [custom, setCustom] = useState(() => !isPreset(value));
  const error = custom && (showError || value !== '') ? allowanceError(value) : null;

  const choose = (choice: Choice) => {
    setCustom(choice === 'custom');
    if (choice !== 'custom') onChange(choice);
  };

  return (
    <div className="grid grid-cols-1 gap-3">
      <SegmentedControl label="Agent's daily limit" options={OPTIONS} value={custom ? 'custom' : (value as Choice)} onChange={choose} />
      {custom && (
        <motion.div variants={fadeUp} initial="hidden" animate="show">
          <TextField
            label="Custom amount per day"
            inputMode="decimal"
            autoComplete="off"
            placeholder="40"
            value={value}
            onChange={(e) => onChange(e.target.value.replace(/[^\d.]/g, ''))}
            error={error}
            trailing={<span className="shrink-0 pr-3.5 font-mono text-[13px] text-muted">{ALLOWANCE_SYMBOL} / day</span>}
          />
        </motion.div>
      )}
    </div>
  );
}
