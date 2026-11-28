"use client";

import type { Approval } from "@/lib/api/types";
import { useCountdown } from "@/hooks/use-countdown";
import { ApprovalActions } from "./approval-actions";
import { ApprovalContext } from "./approval-context";
import { ApprovalDetails } from "./approval-details";
import { ApprovalHero } from "./approval-hero";
import { ApprovalWarnings, NewDeviceWarning } from "./approval-warnings";
import { SimulationCard } from "./simulation-card";

/** The pending request, explained top-down: what → red flags → details → simulated result → why/when → decide. */
export function ApprovalReview({ approval }: { approval: Approval }) {
  const msLeft = useCountdown(approval.expiresAt);
  const warnings = approval.simulation?.warnings ?? [];
  const newDevice = approval.payload.kind === "add_signer" && approval.payload.requestedByNewDevice === true;
  const risky = newDevice || warnings.some((w) => w.severity === "danger");

  return (
    <div className="flex flex-1 flex-col">
      <ApprovalHero approval={approval} risky={risky} />
      <div className="space-y-4">
        {newDevice && <NewDeviceWarning />}
        <ApprovalWarnings warnings={warnings} />
        <ApprovalDetails payload={approval.payload} />
        {approval.simulation && <SimulationCard simulation={approval.simulation} />}
        <ApprovalContext approval={approval} msLeft={msLeft} />
      </div>
      <ApprovalActions id={approval.id} risky={risky} expired={msLeft === 0} />
    </div>
  );
}
