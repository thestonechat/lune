import { Check, ShieldCheck } from 'lucide-react';
import { useState, type FormEvent } from 'react';
import { Button } from '@/components/ui/Button';
import { PasswordField } from '@/components/ui/TextField';
import { useDecideApproval } from '@/hooks/useApprovalDecision';
import { MessageError } from '@/lib/messaging';

/**
 * Password → owner signature on one pending contact save (the background re-checks the password and only accepts
 * contact saves from a framed page). Confirming also unlocks Lune if it was locked.
 */
export function ConfirmForm({ approvalId, onConfirmed }: { approvalId: string; onConfirmed: () => void }) {
  const [password, setPassword] = useState('');
  const { approve } = useDecideApproval(approvalId);
  const error =
    approve.error instanceof MessageError && approve.error.code === 'wrong_password' ? 'That password is not right. Try again.' : (approve.error?.message ?? null);

  const submit = (e: FormEvent) => {
    e.preventDefault();
    if (!password || approve.isPending || approve.isSuccess) return;
    approve.mutate(password, { onSuccess: onConfirmed, onError: () => setPassword('') });
  };

  return (
    <form onSubmit={submit} className="grid gap-3">
      <PasswordField
        label="Lune password"
        placeholder="Your Lune password"
        autoComplete="current-password"
        autoFocus
        value={password}
        onChange={(e) => setPassword(e.target.value)}
        disabled={approve.isSuccess}
        error={error}
      />
      <Button
        type="submit"
        block
        loading={approve.isPending}
        disabled={!password || approve.isSuccess}
        icon={approve.isSuccess ? <Check className="size-4" /> : <ShieldCheck className="size-4" />}
      >
        {approve.isSuccess ? 'Confirmed' : approve.isPending ? 'Confirming…' : 'Confirm & save'}
      </Button>
    </form>
  );
}
