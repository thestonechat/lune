import { Suspense } from "react";
import { ActivityDetailScreen, ActivityDetailSkeleton } from "@/components/activity/activity-detail-screen";

export default function ActivityDetailPage({ params }: PageProps<"/activity/[id]">) {
  return (
    <Suspense fallback={<ActivityDetailSkeleton />}>
      <ActivityDetailScreen params={params} />
    </Suspense>
  );
}
