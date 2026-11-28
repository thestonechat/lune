import { ActivityFeed } from "@/components/activity/activity-feed";
import { PullToRefresh } from "@/components/shell/pull-to-refresh";
import { Screen, ScreenHeader } from "@/components/ui/screen";

export default function ActivityPage() {
  return (
    <Screen>
      <PullToRefresh />
      <ScreenHeader title="Activity" subtitle="Everything you and Lune did, and what the chain stopped." />
      <ActivityFeed />
    </Screen>
  );
}
