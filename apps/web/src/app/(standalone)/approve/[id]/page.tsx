import { Suspense } from "react";
import { ApprovalScreen } from "@/components/approval/approval-screen";
import { ApprovalSkeleton } from "@/components/approval/approval-shell";

/** Explain-before-you-sign. Opened from the extension, notifications, links and the chat. */
export default function ApprovePage({ params }: PageProps<"/approve/[id]">) {
  return (
    <Suspense fallback={<ApprovalSkeleton />}>
      <ApprovalScreen params={params} />
    </Suspense>
  );
}
