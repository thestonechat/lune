import type { Approval, Counterparty } from '@lune/core/contracts';
import { baseUnitsToUsd, SendFailed, SendReview, type SendToken } from '@lune/ui/wallet';
import { useRef, type FormEvent } from 'react';
import { Button } from '@/components/ui/Button';
import { Sheet } from '@/components/ui/Sheet';
import { OwnerProofField } from '@/components/wallet/OwnerProofField';
import { useOwnerProof } from '@/hooks/useOwnerProof';
import { MessageError } from '@/lib/messaging';
import type { SendSigning } from './useSend';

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
  /** Signing lives with the screen, so its outcome lands even if this sheet is gone. */
  signing: SendSigning;
  onDone: () => void;
}

/** Review → password → sent. A transaction that failed on-chain stays here with Try again. */
export function ReviewSheet({ open, onClose, recipient, token, amount, approval, error, onRetry, signing, onDone }: ReviewSheetProps) {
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
          {approval?.status === 'pending' && <PasswordForm key={approval.id} approval={approval} signing={signing} />}
        </SendReview>
      )}
    </Sheet>
  );
}

/** The owner's password or Touch ID unlocks the device key in the background, which signs and submits. */
function PasswordForm({ approval, signing }: { approval: Approval; signing: SendSigning }) {
  const proof = useOwnerProof();
  const field = useRef<HTMLInputElement>(null);
  const wrong = signing.error instanceof MessageError && signing.error.code === 'wrong_password';
  const error = wrong ? 'That password is not right.' : (signing.error?.message ?? null);
  const blocked = approval.simulation?.ok === false;

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    if (blocked) return;
    const given = await proof.get();
    if (!given) return;
    signing.sign(given, () => {
      proof.clear();
      field.current?.focus();
    });
  };

  return (
    <form onSubmit={(e) => void submit(e)} className="grid gap-3 pt-1 motion-safe:animate-wallet-rise">
      <OwnerProofField ref={field} proof={proof} autoFocus error={error} onEdit={() => signing.error && signing.reset()} />
      <Button type="submit" size="lg" block loading={signing.pending} disabled={!proof.ready || blocked}>
        {signing.pending ? 'Sending…' : 'Send'}
      </Button>
    </form>
  );
}
