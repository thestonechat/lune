"use client";

import type { Approval, Counterparty, Money } from "@lune/core/contracts";
import { SendFailed, SendReview } from "@lune/ui/wallet";
import { useState } from "react";
import { PasskeyNotice } from "@/components/approval/passkey-notice";
import { FaceIdButton } from "@/components/ui/face-id-button";
import { Sheet } from "@/components/ui/sheet";
import { useDecideApproval } from "@/hooks/use-approvals";

interface ReviewSheetProps {
  open: boolean;
  onClose: () => void;
  recipient: Counterparty;
  amount: Money;
  usd: number | null;
  /** The approval being created (null while POST /api/send runs) and why it was refused. */
  approval: Approval | null;
  error: string | null;
  /** Create a fresh approval (refused, or the last one failed on-chain). */
  onRetry: () => void;
  /** Signed and submitted: `executed` (sent) or `failed` (shown here as the failure card). */
  onSigned: (approval: Approval) => void;
  onDone: () => void;
}

/** Review → Face ID. A transaction that failed on-chain turns the sheet into its failure card. */
export function ReviewSheet({ open, onClose, recipient, amount, usd, approval, error, onRetry, onSigned, onDone }: ReviewSheetProps) {
  const [failed, setFailed] = useState<Approval | null>(null);
  const showFailed = failed && failed.id === approval?.id;

  return (
    <Sheet open={open} onClose={onClose} title={showFailed ? "Send" : "Review"}>
      <div className="pb-4">
        {showFailed ? (
          <SendFailed message={failed.error} onRetry={onRetry} onDone={onDone} />
        ) : (
          <SendReview recipient={recipient} amount={amount} usd={usd} approval={approval} error={error} onRetry={onRetry}>
            {approval && (
              <FaceIdSign
                key={approval.id}
                approval={approval}
                onResult={(result) => {
                  onSigned(result);
                  if (result.status !== "executed") setFailed(result);
                }}
              />
            )}
          </SendReview>
        )}
      </div>
    </Sheet>
  );
}

/** Prepared on mount so Face ID starts inside the tap (iOS Safari only allows WebAuthn in the gesture). */
function FaceIdSign({ approval, onResult }: { approval: Approval; onResult: (approval: Approval) => void }) {
  const signable = approval.status === "pending" && approval.simulation?.ok !== false;
  const decide = useDecideApproval(approval.id, signable);
  return (
    <div className="space-y-2.5 pt-1">
      {decide.error && <PasskeyNotice error={decide.error} failedTitle="Couldn't send" unchanged="Nothing was sent." />}
      <FaceIdButton
        state={decide.isPending ? "scanning" : decide.isSuccess ? "done" : "idle"}
        onPress={() => decide.approve({ onSuccess: onResult })}
        label="Send with Face ID"
        doneLabel="Sent"
        disabled={!signable || !decide.ready}
      />
    </div>
  );
}
