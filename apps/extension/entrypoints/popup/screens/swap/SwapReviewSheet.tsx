import type { Approval } from '@lune/core/contracts';
import { PriceMoved, RENEW_AT_SECONDS, Shimmer, SwapFailure, SwapReview, useSecondsLeft, WalletButton, type SwapProposal, type SwapQuote, type SwapSession, type SwapToken } from '@lune/ui/wallet';
import { ArrowDownUp } from 'lucide-react';
import { useEffect, useRef, useState, type FormEvent } from 'react';
import { Button } from '@/components/ui/Button';
import { Sheet } from '@/components/ui/Sheet';
import { OwnerProofField } from '@/components/wallet/OwnerProofField';
import { useDecideApproval } from '@/hooks/useApprovalDecision';
import { useOwnerProof, type OwnerProofState } from '@/hooks/useOwnerProof';
import { MessageError } from '@/lib/messaging';
import type { OwnerProof } from '@/lib/vault/vault';

/**
 * Review swap: the terms, then the password or Touch ID. The approval is made when Review is tapped; until it exists
 * the form's quote shows and the password slot shimmers. Before its quote runs out it is renewed in the background (the numbers
 * tick to the new one). A signature refused because the quote ran out or moved is renewed and signed again with the
 * same proof, once per tap, unless what arrives changed enough to ask again; refused again, it shows why.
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
  const proof = useOwnerProof();
  /** The proof last signed with: an outdated refusal signs the renewed approval with it. */
  const [lastProof, setLastProof] = useState<OwnerProof | null>(null);
  /** A signature was refused as outdated: sign the renewed approval with the same proof. */
  const [resign, setResign] = useState(false);
  const [wasOpen, setWasOpen] = useState(session.open);
  if (wasOpen !== session.open) {
    setWasOpen(session.open);
    if (!session.open) {
      proof.clear();
      setLastProof(null);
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
                proof={proof}
                lastProof={lastProof}
                onLastProof={setLastProof}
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

/** The password or Touch ID signs one approval, renewed in the background shortly before its quote runs out. */
function SignSwap({
  proposal,
  session,
  proof,
  lastProof,
  onLastProof,
  resign,
  onResign,
  onSwapped,
}: {
  proposal: SwapProposal<Approval>;
  session: SwapSession<Approval>;
  proof: OwnerProofState;
  lastProof: OwnerProof | null;
  onLastProof: (proof: OwnerProof | null) => void;
  resign: boolean;
  onResign: (resign: boolean) => void;
  onSwapped: (proposal: SwapProposal<Approval>, approval: Approval) => void;
}) {
  const [failed, setFailed] = useState<Approval | null>(null);
  /** Refused as outdated again right after an automatic re-sign: stop retrying and say so. */
  const [gaveUp, setGaveUp] = useState(false);
  const { approve } = useDecideApproval(proposal.approval.id);
  const secondsLeft = useSecondsLeft(proposal.quote.expiresAt);
  const { requote } = session;

  // Not while signing, and not again after a renewal failed (its error offers "Try again").
  const renew = secondsLeft !== null && secondsLeft <= RENEW_AT_SECONDS && !approve.isPending && !approve.isSuccess && !session.error;
  useEffect(() => {
    if (renew) requote();
  }, [renew, requote]);

  /** `auto`: the re-sign after an outdated refusal (one per tap). */
  const sign = (given: OwnerProof, auto = false) => {
    session.signingStarted();
    onLastProof(given);
    approve.mutate(given, {
      onSuccess: (approval) => {
        if (approval.status !== 'failed') return onSwapped(proposal, approval);
        session.signingEnded();
        setFailed(approval);
      },
      onError: (error) => {
        session.signingEnded();
        if (isOutdated(error) && !auto) {
          onResign(true);
          requote();
        } else {
          if (isOutdated(error)) setGaveUp(true);
          proof.clear();
          onLastProof(null);
        }
      },
    });
  };

  // The renewed approval after an outdated refusal: sign it at once unless what arrives moved (then the owner looks).
  const resigned = useRef(false);
  useEffect(() => {
    if (!resign || resigned.current) return;
    resigned.current = true;
    onResign(false);
    if (!session.moved && lastProof) sign(lastProof, true);
  });

  const wrongPassword = approve.error instanceof MessageError && approve.error.code === 'wrong_password';
  if (failed || gaveUp || (approve.error && !wrongPassword && !isOutdated(approve.error))) {
    return (
      <SwapFailure message={failed?.error ?? approve.error?.message ?? null}>
        <WalletButton variant="secondary" size="sm" block onClick={requote}>
          Try again
        </WalletButton>
      </SwapFailure>
    );
  }

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    const given = await proof.get();
    if (given) sign(given);
  };
  const busy = approve.isPending || resign || isOutdated(approve.error);
  return (
    <form onSubmit={(e) => void submit(e)} className="grid gap-2.5">
      {session.moved && !busy && <PriceMoved />}
      <OwnerProofField proof={proof} autoFocus error={wrongPassword ? 'That password is not right.' : null} />
      <Button type="submit" size="lg" block loading={busy} disabled={!proof.ready} icon={<ArrowDownUp className="size-4" />}>
        {busy ? 'Swapping…' : 'Swap'}
      </Button>
    </form>
  );
}
