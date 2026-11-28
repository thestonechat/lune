import type { Approval } from "@lune/core/contracts";

/**
 * The approval screens' risk rule, for the chat card too: a device that asked to join by itself (anyone can ask), or
 * any danger warning (possible manipulation, a first-time recipient over the cap…). Risky = red glow, Reject first.
 */
export const isRiskyApproval = (approval: Approval): boolean =>
  (approval.payload.kind === "add_signer" && approval.payload.requestedByNewDevice === true) || !!approval.simulation?.warnings.some((w) => w.severity === "danger");
