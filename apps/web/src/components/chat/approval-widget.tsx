"use client";

import { Card, isRiskyApproval } from "@lune/ui/chat";
import { CircleCheck, CircleSlash, Clock, OctagonX, ScanFace, ShieldAlert, ShieldX } from "lucide-react";
import type { ReactNode } from "react";
import { useApproval, useDecideApproval } from "@/hooks/use-approvals";
import type { Approval } from "@/lib/api/types";
import { approvalAmount, approvalTitle } from "@/lib/describe";
import { toNumber } from "@/lib/format";
import { AmountDisplay } from "@/components/ui/amount";
import { Button, ButtonLink } from "@/components/ui/button";
import { cn } from "@/components/ui/cn";

const decided: Partial<Record<Approval["status"], { Icon: typeof CircleCheck; text: string; tone: string }>> = {
  approved: { Icon: CircleCheck, text: "Approved with Face ID", tone: "text-ok" },
  executed: { Icon: CircleCheck, text: "Approved with Face ID · done", tone: "text-ok" },
  rejected: { Icon: CircleSlash, text: "You declined this", tone: "text-muted" },
  expired: { Icon: Clock, text: "Expired — ask again if you still want it", tone: "text-muted" },
  failed: { Icon: OctagonX, text: "Approved, but the transaction failed", tone: "text-danger" },
};

/**
 * "Needs your Face ID" — links to /approve/<id> and follows the decision live. A risky request (see `isRiskyApproval`)
 * gets the approval screen's danger treatment: red glow and Reject first; approving anyway happens on that screen.
 */
export function ApprovalWidget({ approval: initial }: { approval: Approval }) {
  const { data } = useApproval(initial.id);
  const approval = data ?? initial;
  // Reject only: approving happens on /approve/<id>, whose prepared request preparing here would overwrite.
  const decide = useDecideApproval(approval.id, false);
  const amount = approvalAmount(approval);
  const outcome = decided[approval.status];
  const risky = !outcome && isRiskyApproval(approval);
  const Icon = risky ? ShieldAlert : ScanFace;
  return (
    <Card
      glow={risky ? "danger" : undefined}
      className={cn("transition-colors", !outcome && !risky && "border-warn/35 bg-warn/10")}
    >
      <div className="flex items-center gap-3">
        <span className={cn("inline-flex size-10 shrink-0 items-center justify-center rounded-full", outcome ? "bg-surface-2 text-muted" : risky ? "bg-danger/15 text-danger" : "bg-warn/20 text-warn")}>
          <Icon className="size-5" aria-hidden />
        </span>
        <span className="min-w-0 flex-1">
          <span className={cn("block text-[13px] font-medium", outcome ? "text-muted" : risky ? "text-danger" : "text-warn")}>
            {outcome ? "Owner approval" : risky ? "Check carefully" : "Needs your Face ID"}
          </span>
          <span className="block text-[15px] font-medium leading-snug">{approvalTitle(approval)}</span>
        </span>
        {amount && <AmountDisplay value={toNumber(amount.amount, amount.token).toLocaleString("en-US", { minimumFractionDigits: 2 })} unit={amount.token.symbol} size="md" className="shrink-0" />}
      </div>
      {approval.reason && <p className="mt-2.5 text-[14px] leading-snug text-muted">{approval.reason}</p>}
      <div className="mt-3" aria-live="polite">
        {outcome ? (
          <Outcome Icon={outcome.Icon} tone={outcome.tone}>
            {approval.status === "rejected" && approval.error ? approval.error : outcome.text}
          </Outcome>
        ) : risky ? (
          <div className="grid gap-2">
            <Button block disabled={decide.isPending} onClick={() => decide.reject()}>
              <ShieldX className="size-5" aria-hidden />
              {decide.isPending ? "Rejecting…" : "Reject"}
            </Button>
            <ButtonLink href={`/approve/${approval.id}?from=/ask`} variant="ghost" block>
              Review the risk
            </ButtonLink>
          </div>
        ) : (
          <ButtonLink href={`/approve/${approval.id}?from=/ask`} variant="primary" block>
            <ScanFace className="size-5" aria-hidden />
            Review &amp; approve
          </ButtonLink>
        )}
      </div>
    </Card>
  );
}

function Outcome({ Icon, tone, children }: { Icon: typeof CircleCheck; tone: string; children: ReactNode }) {
  return (
    <p className={cn("flex min-h-11 items-center gap-2 text-[15px] font-medium", tone)}>
      <Icon className="size-5 shrink-0" aria-hidden />
      {children}
    </p>
  );
}
