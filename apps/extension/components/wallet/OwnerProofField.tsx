import { Fingerprint } from 'lucide-react';
import type { Ref } from 'react';
import { Button } from '@/components/ui/Button';
import { PasswordField } from '@/components/ui/TextField';
import type { OwnerProofState } from '@/hooks/useOwnerProof';

interface OwnerProofFieldProps {
  proof: OwnerProofState;
  /** The confirmation's own error (wrong password, server refusal). */
  error: string | null;
  label?: string;
  hideLabel?: boolean;
  autoFocus?: boolean;
  disabled?: boolean;
  /** The password field, e.g. to refocus it after a wrong password. */
  ref?: Ref<HTMLInputElement>;
  /** The password was edited (clear a stale error). */
  onEdit?: () => void;
}

/** The password field of every owner confirmation — or, with Touch ID set up, a note that submitting asks for it. */
export function OwnerProofField({ proof, error, label = 'Password', hideLabel = true, autoFocus, disabled, ref, onEdit }: OwnerProofFieldProps) {
  if (proof.touchId) {
    const message = proof.touchIdError ?? error;
    return (
      <div className="grid grid-cols-1 gap-1.5">
        <div className="flex min-h-12 items-center justify-between gap-3 rounded-xl border border-line bg-surface-2 py-1.5 pr-1.5 pl-3">
          <span className="flex min-w-0 items-center gap-2 text-[14px]">
            <Fingerprint className="size-4 shrink-0 text-accent" aria-hidden />
            Confirm with Touch ID
          </span>
          <Button variant="ghost" size="sm" onClick={() => proof.choose('password')} disabled={disabled}>
            Use password
          </Button>
        </div>
        {message && (
          <p className="text-[12px] text-danger" role="alert">
            {message}
          </p>
        )}
      </div>
    );
  }
  return (
    <div className="grid grid-cols-1 gap-1.5">
      <PasswordField
        ref={ref}
        label={label}
        hideLabel={hideLabel}
        autoComplete="current-password"
        placeholder="Your Lune password"
        autoFocus={autoFocus}
        value={proof.password}
        onChange={(e) => {
          proof.setPassword(e.target.value);
          onEdit?.();
        }}
        disabled={disabled}
        error={error}
      />
      {proof.available && (
        <Button variant="ghost" size="sm" className="justify-self-start" icon={<Fingerprint className="size-4" />} onClick={() => proof.choose('touchId')} disabled={disabled}>
          Use Touch ID
        </Button>
      )}
    </div>
  );
}
