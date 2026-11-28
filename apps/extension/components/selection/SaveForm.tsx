import { Sparkles } from 'lucide-react';
import { AnimatePresence, motion } from 'motion/react';
import { useEffect, useRef, type MouseEvent } from 'react';
import { Button } from '@/components/ui/Button';
import { cn } from '@/components/ui/cn';
import { Spinner } from '@/components/ui/Spinner';
import { TextField } from '@/components/ui/TextField';
import { fast } from '@/lib/motion';
import { AddressSummary } from './AddressSummary';

/** The name field's suggestion: still being asked, or filled in from the page. */
export type SuggestionState = 'pending' | 'filled' | null;

interface SaveFormProps {
  address: string;
  pageUrl: string;
  name: string;
  suggested: SuggestionState;
  /** Time left in the contact-save grace (saves go through without asking), e.g. "4:32". */
  graceLeft: string | null;
  onNameChange: (name: string) => void;
  /** The contacts check is still running. */
  checking: boolean;
  saving: boolean;
  onConfirm: (event: MouseEvent<HTMLButtonElement>) => void;
  onCancel: () => void;
}

/** A light sweep across the field: looping while Lune reads the page, once more when the name lands. */
function Sweep({ loop }: { loop: boolean }) {
  return (
    <motion.span
      aria-hidden
      className="absolute inset-y-0 left-0 w-2/3 bg-[linear-gradient(90deg,transparent,var(--color-accent-soft),transparent)]"
      initial={{ x: '-100%' }}
      animate={{ x: '160%' }}
      transition={{ duration: loop ? 1.3 : 0.8, ease: 'easeInOut', repeat: loop ? Infinity : 0 }}
    />
  );
}

/** Inside the name field while a suggestion is involved: the sweep, a sparkle, and "Suggested" once it is filled in. */
function SuggestionMark({ state }: { state: SuggestionState }) {
  const out = { opacity: 0, transition: fast };
  return (
    <AnimatePresence>
      {state && [
        <motion.span key="sweep" aria-hidden className="pointer-events-none absolute inset-0 overflow-hidden rounded-[inherit]" exit={out}>
          <Sweep key={state} loop={state === 'pending'} />
        </motion.span>,
        <motion.span key="mark" className="pointer-events-none mr-3 flex shrink-0 items-center gap-1 text-[12px] font-medium text-accent" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={out}>
          <Sparkles aria-hidden className={cn('size-3.5', state === 'pending' && 'motion-safe:animate-pulse')} />
          {state === 'filled' && <span>Suggested</span>}
        </motion.span>,
      ]}
    </AnimatePresence>
  );
}

/** Name + address for a first-time address (also shown while the contacts check runs). */
export function SaveForm({ address, pageUrl, name, suggested, graceLeft, onNameChange, checking, saving, onConfirm, onCancel }: SaveFormProps) {
  const input = useRef<HTMLInputElement>(null);

  // The suggestion is selected when it lands, so typing replaces it.
  useEffect(() => {
    const field = input.current;
    const root = field?.getRootNode();
    if (suggested === 'filled' && field && (root instanceof ShadowRoot || root instanceof Document) && root.activeElement === field) field.select();
  }, [suggested]);

  return (
    // Saving happens only on the (trusted) button click; Enter in the field clicks the submit button natively.
    <form onSubmit={(e) => e.preventDefault()} className="grid min-w-0 grid-cols-1 gap-3">
      <TextField
        ref={input}
        label="Name"
        placeholder="Who is this? e.g. Nika"
        value={name}
        onChange={(e) => onNameChange(e.target.value)}
        maxLength={64}
        autoComplete="off"
        spellCheck={false}
        disabled={saving}
        data-autofocus
        aria-description={suggested === 'filled' ? 'Suggested by Lune from this page' : undefined}
        trailing={<SuggestionMark state={suggested} />}
      />
      <AddressSummary address={address} pageUrl={pageUrl} />
      <div aria-live="polite" className="contents">
        {checking && (
          <p className="flex items-center gap-2 px-0.5 text-[13px] text-muted">
            <Spinner className="size-4" />
            Checking your contacts…
          </p>
        )}
      </div>
      <div className="flex gap-2">
        <Button variant="ghost" onClick={onCancel} disabled={saving}>
          Cancel
        </Button>
        <Button type="submit" className="flex-1" loading={saving} disabled={checking || !name.trim()} onClick={onConfirm}>
          {saving ? 'Saving…' : 'Save contact'}
        </Button>
      </div>
      {graceLeft && <p className="-mt-1 text-center text-[12px] text-muted tabular">Saving without asking · {graceLeft}</p>}
    </form>
  );
}
