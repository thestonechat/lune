import { Suspense } from "react";
import { ApprovalScreen } from "@/components/approval/approval-screen";
import { ApprovalShell, ApprovalSkeletonBody } from "@/components/approval/approval-shell";

/** Explain-before-you-sign. Opened from the extension, notifications, links and the chat. */
export default function ApprovePage() {
  // The screen reads `?from=` (where "Back to Lune" goes), which only the browser knows.
  return (
    <Suspense
      fallback={
        <ApprovalShell>
          <ApprovalSkeletonBody />
        </ApprovalShell>
      }
    >
      <ApprovalScreen />
    </Suspense>
  );
}
