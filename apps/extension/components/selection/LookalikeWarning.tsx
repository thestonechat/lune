import type { LookalikeCheck } from '@lune/core/contracts';
import { AnimatePresence, motion } from 'motion/react';
import { useState, type MouseEvent } from 'react';
import { AddressText } from '@/components/ui/AddressText';
import { Button } from '@/components/ui/Button';
import { Eyebrow } from '@/components/ui/Eyebrow';
import { Callout } from '@/components/ui/Callout';
import { TextField } from '@/components/ui/TextField';
import { fadeUp } from '@/lib/motion';

interface LookalikeWarningProps {
  check: LookalikeCheck;
  name: string;
  onNameChange: (name: string) => void;
  saving: boolean;
  onConfirm: (event: MouseEvent<HTMLButtonElement>) => void;
  onCancel: () => void;
}

/**
 * Address-poisoning guard: the selection shares its edges with a saved address but not its middle.
 * The safe action is primary and focused; saving anyway needs an explicit confirmation first.
 */
export function LookalikeWarning({ check, name, onNameChange, saving, onConfirm, onCancel }: LookalikeWarningProps) {
  const [confirmed, setConfirmed] = useState(saving);
  const match = check.matches[0];
  const owner = match?.contact?.name;
  const possessive = owner ? `${owner}'s` : 'a saved';

  return (
    <form onSubmit={(e) => e.preventDefault()} className="grid gap-3">
      <Callout tone="shield" title={`Looks like ${possessive} address but differs in the middle`}>
        Scammers use lookalike addresses so you copy the wrong one.
      </Callout>
      <dl className="grid gap-2.5 rounded-xl border border-line bg-surface-2 px-3 py-2.5">
        <div className="grid gap-0.5">
          <dt>
            <Eyebrow>Selected on this page</Eyebrow>
          </dt>
          <dd>
            <AddressText address={check.address} emphasizeMiddle />
          </dd>
        </div>
        {match && (
          <div className="grid gap-0.5">
            <dt>
              <Eyebrow>{owner ? `${owner} · saved` : 'Saved address'}</Eyebrow>
            </dt>
            <dd>
              <AddressText address={match.address} emphasizeMiddle />
            </dd>
          </div>
        )}
      </dl>
      <label className="flex items-start gap-2.5 px-0.5 text-[13px] leading-snug text-ink">
        <input
          type="checkbox"
          checked={confirmed}
          onChange={(e) => setConfirmed(e.target.checked)}
          disabled={saving}
          className="mt-0.5 size-4 shrink-0 accent-danger"
        />
        I checked this exact address with the sender and still want to save it.
      </label>
      <AnimatePresence initial={false}>
        {confirmed && (
          <motion.div variants={fadeUp} initial="hidden" animate="show" exit="exit">
            <TextField label="Name" placeholder="Who is this?" value={name} onChange={(e) => onNameChange(e.target.value)} maxLength={64} autoComplete="off" spellCheck={false} disabled={saving} />
          </motion.div>
        )}
      </AnimatePresence>
      <div className="grid gap-2">
        <Button block onClick={onCancel} disabled={saving} data-autofocus>
          Don't save
        </Button>
        {/* Not a submit button: Enter in the name field must never save a suspected lookalike. */}
        <Button variant="danger" block loading={saving} disabled={!confirmed || !name.trim()} onClick={onConfirm}>
          {saving ? 'Saving…' : 'Save anyway'}
        </Button>
      </div>
    </form>
  );
}
