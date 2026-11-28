"use client";

import { ShieldX } from "lucide-react";
import { useState } from "react";
import { useDecideApproval } from "@/hooks/use-approvals";
import { describePasskeyError } from "@/lib/owner-sign";
import { Button } from "@/components/ui/button";
import { FaceIdButton, type FaceIdState } from "@/components/ui/face-id-button";
import { Notice } from "@/components/ui/notice";
import { Toggle } from "@/components/ui/toggle";

/**
 * Approve (Face ID) / Reject. For risky requests Reject becomes the primary action and approving
 * needs a deliberate "approve anyway" step first.
 */
export function ApprovalActions({ id, risky, expired }: { id: string; risky: boolean; expired: boolean }) {
  const decide = useDecideApproval(id, !expired);
  const [override, setOverride] = useState(false);
  const { approving } = decide;
  const faceState: FaceIdState = approving && decide.isPending ? "scanning" : approving && decide.isSuccess ? "done" : "idle";
  const locked = expired || decide.isPending || decide.isSuccess;
  const rejecting = decide.variables === "reject" && decide.isPending;

  const approve = <FaceIdButton state={faceState} disabled={locked || !decide.ready} onPress={() => decide.approve()} label={risky ? "Approve anyway with Face ID" : undefined} />;

  return (
    <div className="sticky bottom-0 mt-auto bg-gradient-to-t from-bg from-75% to-transparent pt-8 pb-safe">
      <div className="space-y-2.5">
        {decide.error && !expired && (
          <Notice tone="danger" title={decide.isError && !approving ? "Couldn't reject" : "Couldn't approve"}>
            {describePasskeyError(decide.error).message}
          </Notice>
        )}
        {expired && !decide.isSuccess && <Notice tone="warn" title="This request just expired">Nothing was sent. Ask Lune again if you still want it.</Notice>}
        {risky ? (
          <>
            <Button size="lg" block disabled={locked} onClick={() => decide.reject()}>
              <ShieldX className="size-5" aria-hidden />
              {rejecting ? "Rejecting…" : "Reject, send nothing"}
            </Button>
            <div className="flex min-h-14 items-center justify-between gap-3 rounded-card border border-line bg-surface pl-4 pr-2">
              <span aria-hidden className="text-[14px] leading-snug text-muted">
                I understand the risk
              </span>
              <Toggle checked={override} onChange={setOverride} label="I understand the risk and want to approve anyway" disabled={locked} />
            </div>
            {override && approve}
          </>
        ) : (
          <>
            {approve}
            <Button variant="ghost" size="lg" block disabled={locked} onClick={() => decide.reject()}>
              {rejecting ? "Rejecting…" : "Reject"}
            </Button>
          </>
        )}
      </div>
    </div>
  );
}
