import type { Approval } from '@lune/core/contracts';
import { Fingerprint } from 'lucide-react';
import { useState, type FormEvent } from 'react';
import { Button } from '@/components/ui/Button';
import { Sheet } from '@/components/ui/Sheet';
import { PasswordField } from '@/components/ui/TextField';
import { useDecideApproval } from '@/hooks/useApprovalDecision';
import { MessageError } from '@/lib/messaging';

interface ApproveSheetProps {
  approval: Approval;
  open: boolean;
  onClose: () => void;
  onApproved?: (approval: Approval) => void;
  /** "Approve & send", "Approve swap" … */
  confirmLabel?: string;
}

/** Password re-entry before the owner key signs. Used by the popup approval screen and chat approval cards. */
export function ApproveSheet({ approval, open, onClose, onApproved, confirmLabel = 'Approve' }: ApproveSheetProps) {
  const [password, setPassword] = useState('');
  const { approve } = useDecideApproval(approval.id);
  const error = approve.error instanceof MessageError && approve.error.code === 'wrong_password' ? 'That password is not right.' : (approve.error?.message ?? null);

  const submit = (e: FormEvent) => {
    e.preventDefault();
    approve.mutate(password, {
      onSuccess: (result) => {
        setPassword('');
        onApproved?.(result);
        onClose();
      },
      onError: () => setPassword(''),
    });
  };

  return (
    <Sheet open={open} onClose={onClose} title="Confirm with your password" description="Your key never leaves this browser.">
      <form onSubmit={submit} className="grid gap-3">
        <PasswordField label="Password" hideLabel autoComplete="current-password" value={password} onChange={(e) => setPassword(e.target.value)} error={error} placeholder="Your Lune password" />
        <Button type="submit" size="lg" block loading={approve.isPending} disabled={!password} icon={<Fingerprint className="size-4" />}>
          {approve.isPending ? 'Signing…' : confirmLabel}
        </Button>
      </form>
    </Sheet>
  );
}
