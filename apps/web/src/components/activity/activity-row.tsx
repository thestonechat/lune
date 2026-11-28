import type { ActivityItem } from "@/lib/api/types";
import { describeActivity } from "@/lib/describe";
import { formatDelta, formatRelative, formatTime } from "@/lib/format";
import { cn } from "@/components/ui/cn";
import { ListRow } from "@/components/ui/list";
import { StatusPill } from "@/components/ui/status-pill";
import { ActivityIcon } from "./activity-icon";
import { useBaseMint } from "@/hooks/use-allowance";

/** `time="clock"` shows "9:41 AM" — for lists already grouped by day. */
export function ActivityRow({ item, time = "relative" }: { item: ActivityItem; time?: "relative" | "clock" }) {
  const view = describeActivity(item, useBaseMint());
  const main = view.changes[0];
  const trailing =
    view.tone === "blocked" ? null : item.status === "failed" ? (
      <StatusPill tone="danger">Failed</StatusPill>
    ) : main ? (
      <span className={cn("font-mono text-[14px] font-medium tabular-nums", main.delta.startsWith("-") ? "text-ink" : "text-ok")}>{formatDelta(main)}</span>
    ) : null;
  return (
    <ListRow
      href={`/activity/${item.id}`}
      chevron={false}
      className={cn(view.tone === "blocked" && "bg-danger/[0.06]")}
      leading={<ActivityIcon tone={view.tone} />}
      title={view.title}
      subtitle={`${view.subtitle} · ${time === "clock" ? formatTime(item.at) : formatRelative(item.at)}`}
      trailing={trailing}
    />
  );
}
