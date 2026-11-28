"use client";

import { FaceIdButton } from "@/components/ui/face-id-button";
import { useDecideApproval } from "@/hooks/use-approvals";
import { PasskeyNotice } from "./passkey-notice";

/**
 * Second tap of an inline owner action (save a contact, change the limit): the first tap created `approvalId`,
 * this one signs it. The request is prepared on mount so Face ID starts right inside the tap.
 */
export function ConfirmWithFaceId({
  approvalId,
  label = "Confirm with Face ID",
  doneLabel,
  unchanged,
  onDone,
}: {
  approvalId: string;
  label?: string;
  doneLabel: string;
  unchanged: string;
  onDone: () => void;
}) {
  const decide = useDecideApproval(approvalId);
  return (
    <>
      {decide.error && <PasskeyNotice error={decide.error} failedTitle="Couldn't confirm" unchanged={unchanged} />}
      <FaceIdButton
        state={decide.isPending ? "scanning" : decide.isSuccess ? "done" : "idle"}
        onPress={() => decide.approve({ onSuccess: onDone })}
        label={label}
        doneLabel={doneLabel}
        disabled={!decide.ready}
      />
    </>
  );
}
