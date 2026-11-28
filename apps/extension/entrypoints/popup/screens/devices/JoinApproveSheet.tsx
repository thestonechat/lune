import { Fingerprint } from 'lucide-react';
import type { FormEvent } from 'react';
import { Button } from '@/components/ui/Button';
import { Sheet } from '@/components/ui/Sheet';
import { OwnerProofField } from '@/components/wallet/OwnerProofField';
import { useOwnerProof } from '@/hooks/useOwnerProof';
import { describeJoinError, useApproveJoin } from './useJoinReview';

interface JoinApproveSheetProps {
  code: string;
  label: string;
  open: boolean;
  /** Keep it stable: the sheet refocuses its input whenever this changes. */
  onClose: () => void;
  onApproved: () => void;
}

/** Password or Touch ID before this browser's key signs the new device onto the wallet. */
export function JoinApproveSheet({ code, label, open, onClose, onApproved }: JoinApproveSheetProps) {
  const proof = useOwnerProof();
  const approve = useApproveJoin();
  const error = approve.error ? describeJoinError(approve.error) : null;

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    const given = await proof.get();
    if (!given) return;
    approve.mutate(
      { code, proof: given },
      {
        onSuccess: () => {
          proof.clear();
          onApproved();
        },
        onError: proof.clear,
      },
    );
  };

  return (
    <Sheet open={open} onClose={onClose} title={proof.touchId ? 'Confirm with Touch ID' : 'Confirm with your password'} description="Your key never leaves this browser.">
      <form onSubmit={(e) => void submit(e)} className="grid gap-3">
        <OwnerProofField proof={proof} error={error} />
        <Button type="submit" variant="danger" size="lg" block loading={approve.isPending} disabled={!proof.ready} icon={<Fingerprint className="size-4" />}>
          {approve.isPending ? 'Signing…' : `Approve ${label}`}
        </Button>
      </form>
    </Sheet>
  );
}
