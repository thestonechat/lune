import type { Approval, Counterparty } from '@lune/core/contracts';
import { baseUnitsToUsd, SendFailed, SendReview, type SendToken } from '@lune/ui/wallet';
import { useRef, type FormEvent } from 'react';
import { Button } from '@/components/ui/Button';
import { Sheet } from '@/components/ui/Sheet';
import { OwnerProofField } from '@/components/wallet/OwnerProofField';
import { useDecideApproval } from '@/hooks/useApprovalDecision';
import { useOwnerProof } from '@/hooks/useOwnerProof';
import { MessageError } from '@/lib/messaging';

interface ReviewSheetProps {
  open: boolean;
  /** Stable: the Sheet refocuses when it changes. */
  onClose: () => void;
  recipient: Counterparty;
  token: SendToken;
  amount: bigint;
  /** null while POST /api/send creates it; then the signed result. */
  approval: Approval | null;
  /** The server refused to create it. */
  error: string | null;
  onRetry: () => void;
  onSigned: (approval: Approval) => void;
  onDone: () => void;
}

/** Review → password → sent. A transaction that failed on-chain stays here with Try again. */
export function ReviewSheet({ open, onClose, recipient, token, amount, approval, error, onRetry, onSigned, onDone }: ReviewSheetProps) {
  const failed = approval?.status === 'failed';
  return (
    <Sheet open={open} onClose={onClose} title={failed ? 'Send' : 'Review'}>
      {failed ? (
        <SendFailed message={approval.error} onRetry={onRetry} onDone={onDone} compact />
      ) : (
        <SendReview
          recipient={recipient}
          amount={{ token: token.token, amount: amount.toString() }}
          usd={baseUnitsToUsd(amount, token.token.decimals, token.priceUsd)}
          approval={approval}
          error={error}
          onRetry={onRetry}
          compact
        >
          {approval?.status === 'pending' && <PasswordForm key={approval.id} approval={approval} onSigned={onSigned} />}
        </SendReview>
      )}
    </Sheet>
  );
}

/** The owner's password or Touch ID unlocks the device key in the background, which signs and submits. */
function PasswordForm({ approval, onSigned }: { approval: Approval; onSigned: (approval: Approval) => void }) {
  const proof = useOwnerProof();
  const field = useRef<HTMLInputElement>(null);
  const { approve } = useDecideApproval(approval.id);
  const wrong = approve.error instanceof MessageError && approve.error.code === 'wrong_password';
  const error = wrong ? 'That password is not right.' : (approve.error?.message ?? null);
  const blocked = approval.simulation?.ok === false;

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    if (blocked) return;
    const given = await proof.get();
    if (!given) return;
    approve.mutate(given, {
      onSuccess: onSigned,
      onError: () => {
        proof.clear();
        field.current?.focus();
      },
    });
  };

  return (
    <form onSubmit={(e) => void submit(e)} className="grid gap-3 pt-1 motion-safe:animate-wallet-rise">
      <OwnerProofField ref={field} proof={proof} autoFocus error={error} onEdit={() => approve.isError && approve.reset()} />
      <Button type="submit" size="lg" block loading={approve.isPending} disabled={!proof.ready || blocked}>
        {approve.isPending ? 'Sending…' : 'Send'}
      </Button>
    </form>
  );
}
