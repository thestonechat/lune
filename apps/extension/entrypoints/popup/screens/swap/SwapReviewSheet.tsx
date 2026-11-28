import type { Approval } from '@lune/core/contracts';
import { PriceMoved, RENEW_AT_SECONDS, Shimmer, SwapFailure, SwapReview, useSecondsLeft, WalletButton, type SwapProposal, type SwapQuote, type SwapSession, type SwapToken } from '@lune/ui/wallet';
import { ArrowDownUp } from 'lucide-react';
import { useEffect, useRef, useState, type FormEvent } from 'react';
import { Button } from '@/components/ui/Button';
import { Sheet } from '@/components/ui/Sheet';
import { PasswordField } from '@/components/ui/TextField';
import { useDecideApproval } from '@/hooks/useApprovalDecision';
import { MessageError } from '@/lib/messaging';

/**
 * Review swap: the terms, then the password. The approval is made when Review is tapped; until it exists the form's
 * quote shows and the password slot shimmers. Before its quote runs out it is renewed in the background (the numbers
 * tick to the new one). A signature refused because the quote ran out or moved is renewed and signed again with the
 * same password, unless what arrives changed enough to ask again.
 */
export function SwapReviewSheet({
  session,
  quote,
  tokens,
  onSwapped,
}: {
  session: SwapSession<Approval>;
  quote: SwapQuote | undefined;
  tokens: SwapToken[] | undefined;
  onSwapped: (proposal: SwapProposal<Approval>, approval: Approval) => void;
}) {
  const { proposal, creating, error } = session;
  const shown = proposal?.quote ?? quote;
  const [password, setPassword] = useState('');
  /** A signature was refused as outdated: sign the renewed approval with the same password. */
  const [resign, setResign] = useState(false);
  const [wasOpen, setWasOpen] = useState(session.open);
  if (wasOpen !== session.open) {
    setWasOpen(session.open);
    if (!session.open) {
      setPassword('');
      setResign(false);
    }
  }
  return (
    <Sheet open={session.open} onClose={session.close} title="Review swap">
      {shown && (
        <div className="scrollbar-thin -mx-4 max-h-[476px] overflow-y-auto px-4">
          <SwapReview quote={shown} tokens={tokens} refreshing={creating} compact>
            {error && !creating ? (
              <SwapFailure title="Couldn't prepare this swap" message={error.message}>
                <WalletButton variant="secondary" size="sm" block onClick={session.requote}>
                  Try again
                </WalletButton>
              </SwapFailure>
            ) : proposal && !creating ? (
              <SignSwap
                key={proposal.approval.id}
                proposal={proposal}
                session={session}
                password={password}
                onPassword={setPassword}
                resign={resign}
                onResign={setResign}
                onSwapped={onSwapped}
              />
            ) : (
              <Shimmer className="h-[92px] w-full rounded-xl" />
            )}
          </SwapReview>
        </div>
      )}
    </Sheet>
  );
}

const isOutdated = (error: Error | null) => error instanceof MessageError && (error.code === 'expired' || error.code === 'conflict');

/** The password signs one approval, renewed in the background shortly before its quote runs out. */
function SignSwap({
  proposal,
  session,
  password,
  onPassword,
  resign,
  onResign,
  onSwapped,
}: {
  proposal: SwapProposal<Approval>;
  session: SwapSession<Approval>;
  password: string;
  onPassword: (password: string) => void;
  resign: boolean;
  onResign: (resign: boolean) => void;
  onSwapped: (proposal: SwapProposal<Approval>, approval: Approval) => void;
}) {
  const [failed, setFailed] = useState<Approval | null>(null);
  const { approve } = useDecideApproval(proposal.approval.id);
  const secondsLeft = useSecondsLeft(proposal.quote.expiresAt);
  const { requote } = session;

  // Not while signing, and not again after a renewal failed (its error offers "Try again").
  const renew = secondsLeft !== null && secondsLeft <= RENEW_AT_SECONDS && !approve.isPending && !approve.isSuccess && !session.error;
  useEffect(() => {
    if (renew) requote();
  }, [renew, requote]);

  const sign = () => {
    session.signingStarted();
    approve.mutate(password, {
      onSuccess: (approval) => {
        if (approval.status !== 'failed') return onSwapped(proposal, approval);
        session.signingEnded();
        setFailed(approval);
      },
      onError: (error) => {
        session.signingEnded();
        if (isOutdated(error)) {
          onResign(true);
          requote();
        } else onPassword('');
      },
    });
  };

  // The renewed approval after an outdated refusal: sign it at once unless what arrives moved (then the owner looks).
  const resigned = useRef(false);
  useEffect(() => {
    if (!resign || resigned.current) return;
    resigned.current = true;
    onResign(false);
    if (!session.moved && password) sign();
  });

  const wrongPassword = approve.error instanceof MessageError && approve.error.code === 'wrong_password';
  if (failed || (approve.error && !wrongPassword && !isOutdated(approve.error))) {
    return (
      <SwapFailure message={failed?.error ?? approve.error?.message ?? null}>
        <WalletButton variant="secondary" size="sm" block onClick={requote}>
          Try again
        </WalletButton>
      </SwapFailure>
    );
  }

  const submit = (e: FormEvent) => {
    e.preventDefault();
    sign();
  };
  const busy = approve.isPending || resign || isOutdated(approve.error);
  return (
    <form onSubmit={submit} className="grid gap-2.5">
      {session.moved && !busy && <PriceMoved />}
      <PasswordField
        label="Password"
        hideLabel
        autoComplete="current-password"
        value={password}
        onChange={(e) => onPassword(e.target.value)}
        error={wrongPassword ? 'That password is not right.' : null}
        placeholder="Your Lune password"
        autoFocus
      />
      <Button type="submit" size="lg" block loading={busy} disabled={!password} icon={<ArrowDownUp className="size-4" />}>
        {busy ? 'Swapping…' : 'Swap'}
      </Button>
    </form>
  );
}
