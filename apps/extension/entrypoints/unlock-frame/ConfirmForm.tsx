import { Check, ShieldCheck } from 'lucide-react';
import type { FormEvent } from 'react';
import { Button } from '@/components/ui/Button';
import { OwnerProofField } from '@/components/wallet/OwnerProofField';
import { useDecideApproval } from '@/hooks/useApprovalDecision';
import { useOwnerProof } from '@/hooks/useOwnerProof';
import { MessageError } from '@/lib/messaging';

/**
 * Password or Touch ID → owner signature on one pending contact save (the background re-checks the proof and only
 * accepts contact saves from a framed page). Confirming also unlocks Lune if it was locked, and lets further contact
 * saves through for 5 minutes.
 */
export function ConfirmForm({ approvalId, onConfirmed }: { approvalId: string; onConfirmed: () => void }) {
  const proof = useOwnerProof();
  const { approve } = useDecideApproval(approvalId);
  const error =
    approve.error instanceof MessageError && approve.error.code === 'wrong_password' ? 'That password is not right. Try again.' : (approve.error?.message ?? null);

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    if (approve.isPending || approve.isSuccess) return;
    const given = await proof.get();
    if (given) approve.mutate(given, { onSuccess: onConfirmed, onError: proof.clear });
  };

  return (
    <form onSubmit={(e) => void submit(e)} className="grid gap-3">
      <OwnerProofField proof={proof} label="Lune password" hideLabel={false} autoFocus disabled={approve.isSuccess} error={error} />
      <Button
        type="submit"
        block
        loading={approve.isPending}
        disabled={!proof.ready || approve.isSuccess}
        icon={approve.isSuccess ? <Check className="size-4" /> : <ShieldCheck className="size-4" />}
      >
        {approve.isSuccess ? 'Confirmed' : approve.isPending ? 'Confirming…' : 'Confirm & save'}
      </Button>
    </form>
  );
}
