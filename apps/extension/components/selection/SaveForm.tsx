import type { MouseEvent } from 'react';
import { Button } from '@/components/ui/Button';
import { Callout } from '@/components/ui/Callout';
import { Spinner } from '@/components/ui/Spinner';
import { TextField } from '@/components/ui/TextField';
import { AddressSummary } from './AddressSummary';

interface SaveFormProps {
  address: string;
  pageUrl: string;
  name: string;
  onNameChange: (name: string) => void;
  /** The contacts check is still running. */
  checking: boolean;
  saving: boolean;
  onConfirm: (event: MouseEvent<HTMLButtonElement>) => void;
  onCancel: () => void;
}

/** Name + address for a first-time address (also shown while the contacts check runs). */
export function SaveForm({ address, pageUrl, name, onNameChange, checking, saving, onConfirm, onCancel }: SaveFormProps) {
  return (
    // Saving happens only on the (trusted) button click; Enter in the field clicks the submit button natively.
    <form onSubmit={(e) => e.preventDefault()} className="grid gap-3">
      <TextField
        label="Name"
        placeholder="Who is this? e.g. Nika"
        value={name}
        onChange={(e) => onNameChange(e.target.value)}
        maxLength={64}
        autoComplete="off"
        spellCheck={false}
        disabled={saving}
        data-autofocus
      />
      <AddressSummary address={address} pageUrl={pageUrl} />
      <div aria-live="polite">
        {checking ? (
          <p className="flex items-center gap-2 px-0.5 text-[13px] text-muted">
            <Spinner className="size-4" />
            Checking your contacts…
          </p>
        ) : (
          <Callout tone="info" title="New address">
            Double-check it with the sender before you save it.
          </Callout>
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
    </form>
  );
}
