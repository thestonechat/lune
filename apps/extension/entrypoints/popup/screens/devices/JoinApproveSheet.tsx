import { Fingerprint } from 'lucide-react';
import { useState, type FormEvent } from 'react';
import { Button } from '@/components/ui/Button';
import { Sheet } from '@/components/ui/Sheet';
import { PasswordField } from '@/components/ui/TextField';
import { describeJoinError, useApproveJoin } from './useJoinReview';

interface JoinApproveSheetProps {
  code: string;
  label: string;
  open: boolean;
  /** Keep it stable: the sheet refocuses its input whenever this changes. */
  onClose: () => void;
  onApproved: () => void;
}

/** Password re-entry before this browser's key signs the new device onto the wallet. */
export function JoinApproveSheet({ code, label, open, onClose, onApproved }: JoinApproveSheetProps) {
  const [password, setPassword] = useState('');
  const approve = useApproveJoin();
  const error = approve.error ? describeJoinError(approve.error) : null;

  const submit = (e: FormEvent) => {
    e.preventDefault();
    approve.mutate(
      { code, password },
      {
        onSuccess: () => {
          setPassword('');
          onApproved();
        },
        onError: () => setPassword(''),
      },
    );
  };

  return (
    <Sheet open={open} onClose={onClose} title="Confirm with your password" description="Your key never leaves this browser.">
      <form onSubmit={submit} className="grid gap-3">
        <PasswordField label="Password" hideLabel autoComplete="current-password" value={password} onChange={(e) => setPassword(e.target.value)} error={error} placeholder="Your Lune password" />
        <Button type="submit" variant="danger" size="lg" block loading={approve.isPending} disabled={!password} icon={<Fingerprint className="size-4" />}>
          {approve.isPending ? 'Signing…' : `Approve ${label}`}
        </Button>
      </form>
    </Sheet>
  );
}
