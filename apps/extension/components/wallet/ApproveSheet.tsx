import type { Approval } from '@lune/core/contracts';
import { Fingerprint } from 'lucide-react';
import type { FormEvent } from 'react';
import { Button } from '@/components/ui/Button';
import { Sheet } from '@/components/ui/Sheet';
import { useDecideApproval } from '@/hooks/useApprovalDecision';
import { useOwnerProof } from '@/hooks/useOwnerProof';
import { MessageError } from '@/lib/messaging';
import { OwnerProofField } from './OwnerProofField';

interface ApproveSheetProps {
  approval: Approval;
  open: boolean;
  onClose: () => void;
  onApproved?: (approval: Approval) => void;
  /** "Approve & send", "Approve swap" … */
  confirmLabel?: string;
}

/** Password or Touch ID before the owner key signs. Used by the popup approval screen and chat approval cards. */
export function ApproveSheet({ approval, open, onClose, onApproved, confirmLabel = 'Approve' }: ApproveSheetProps) {
  const proof = useOwnerProof();
  const { approve } = useDecideApproval(approval.id);
  const error = approve.error instanceof MessageError && approve.error.code === 'wrong_password' ? 'That password is not right.' : (approve.error?.message ?? null);

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    const given = await proof.get();
    if (!given) return;
    approve.mutate(given, {
      onSuccess: (result) => {
        proof.clear();
        onApproved?.(result);
        onClose();
      },
      onError: proof.clear,
    });
  };

  return (
    <Sheet open={open} onClose={onClose} title={proof.touchId ? 'Confirm with Touch ID' : 'Confirm with your password'} description="Your key never leaves this browser.">
      <form onSubmit={(e) => void submit(e)} className="grid gap-3">
        <OwnerProofField proof={proof} error={error} />
        <Button type="submit" size="lg" block loading={approve.isPending} disabled={!proof.ready} icon={<Fingerprint className="size-4" />}>
          {approve.isPending ? 'Signing…' : confirmLabel}
        </Button>
      </form>
    </Sheet>
  );
}
