"use client";

import { PriceMoved, RENEW_AT_SECONDS, Shimmer, SwapFailure, SwapReview, useSecondsLeft, WalletButton, type SwapProposal, type SwapQuote, type SwapSession, type SwapToken } from "@lune/ui/wallet";
import { useEffect, useState } from "react";
import { PasskeyNotice } from "@/components/approval/passkey-notice";
import { FaceIdButton } from "@/components/ui/face-id-button";
import { Sheet } from "@/components/ui/sheet";
import { useDecideApproval } from "@/hooks/use-approvals";
import { isOutdatedQuote } from "@/hooks/use-swap";
import type { Approval } from "@/lib/api/types";

/**
 * Review swap: the terms, then Face ID. The approval is made when Review is tapped; until it exists the form's quote
 * shows and the button shimmers. Before its quote runs out it is renewed in the background (the numbers tick to the new
 * one); only a change worth a second look says so.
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
  return (
    <Sheet open={session.open} onClose={session.close} title="Review swap">
      {shown && (
        <div className="pb-4">
          <SwapReview quote={shown} tokens={tokens} refreshing={creating}>
            {error && !creating ? (
              <SwapFailure title="Couldn't prepare this swap" message={error.message}>
                <WalletButton variant="secondary" size="md" block onClick={session.requote}>
                  Try again
                </WalletButton>
              </SwapFailure>
            ) : proposal && !creating ? (
              <SignSwap key={proposal.approval.id} proposal={proposal} session={session} onSwapped={onSwapped} />
            ) : (
              <Shimmer className="h-14 w-full rounded-2xl" />
            )}
          </SwapReview>
        </div>
      )}
    </Sheet>
  );
}

/** Face ID for one approval: prepared on mount so the tap starts it at once (iOS). Renewed shortly before it runs out. */
function SignSwap({ proposal, session, onSwapped }: { proposal: SwapProposal<Approval>; session: SwapSession<Approval>; onSwapped: (proposal: SwapProposal<Approval>, approval: Approval) => void }) {
  const decide = useDecideApproval(proposal.approval.id);
  const secondsLeft = useSecondsLeft(proposal.quote.expiresAt);
  const [failed, setFailed] = useState<Approval | null>(null);
  const { requote } = session;

  // Not while signing, and not again after a renewal failed (its error offers "Try again").
  const renew = secondsLeft !== null && secondsLeft <= RENEW_AT_SECONDS && !decide.isPending && !decide.isSuccess && !session.error;
  useEffect(() => {
    if (renew) requote();
  }, [renew, requote]);

  if (failed) {
    return (
      <SwapFailure message={failed.error}>
        <WalletButton variant="secondary" size="md" block onClick={requote}>
          Try again
        </WalletButton>
      </SwapFailure>
    );
  }

  const sign = () => {
    if (!decide.ready) return;
    session.signingStarted();
    decide.approve({
      onSuccess: (approval) => {
        if (approval.status !== "failed") return onSwapped(proposal, approval);
        session.signingEnded();
        setFailed(approval);
      },
      onError: (error) => {
        session.signingEnded();
        if (isOutdatedQuote(error)) requote();
      },
    });
  };
  return (
    <div className="flex flex-col gap-3">
      {session.moved && !decide.isPending && !decide.isSuccess && <PriceMoved />}
      {decide.error && !isOutdatedQuote(decide.error) && <PasskeyNotice error={decide.error} failedTitle="Couldn't swap" unchanged="Nothing moved." />}
      <FaceIdButton
        state={decide.isPending ? "scanning" : decide.isSuccess ? "done" : "idle"}
        onPress={sign}
        label="Swap with Face ID"
        doneLabel="Swapped"
        disabled={!decide.ready}
      />
    </div>
  );
}
