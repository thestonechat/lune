"use client";

import { Inbox } from "lucide-react";
import { useState, type CSSProperties } from "react";
import type { ActivityItem } from "@/lib/api/types";
import { useActivity } from "@/hooks/use-activity";
import { Button } from "@/components/ui/button";
import { SectionTitle } from "@/components/ui/card";
import { cn } from "@/components/ui/cn";
import { press } from "@/components/ui/motion";
import { EmptyState } from "@/components/ui/empty-state";
import { ListGroup } from "@/components/ui/list";
import { Skeleton } from "@/components/ui/skeleton";
import { useEntrance } from "@/components/ui/stagger";
import { ActivityRow } from "./activity-row";

const filters = [
  { id: "all", label: "All", match: () => true },
  { id: "ai", label: "Lune", match: (i: ActivityItem) => i.signer === "ai_agent" },
  { id: "you", label: "You", match: (i: ActivityItem) => i.signer === "owner" },
  { id: "rules", label: "Rules", match: (i: ActivityItem) => i.type === "rule_run" },
  { id: "blocked", label: "Blocked", match: (i: ActivityItem) => i.type === "blocked" },
] as const;

type FilterId = (typeof filters)[number]["id"];

function dayLabel(iso: string, now = new Date()) {
  const d = new Date(iso);
  const yesterday = new Date(now);
  yesterday.setDate(now.getDate() - 1);
  if (d.toDateString() === now.toDateString()) return "Today";
  if (d.toDateString() === yesterday.toDateString()) return "Yesterday";
  return d.toLocaleDateString("en-US", { weekday: "short", month: "short", day: "numeric" });
}

/** Items are newest-first, so consecutive grouping keeps day order. */
function groupByDay(items: ActivityItem[]) {
  const groups: { label: string; items: ActivityItem[] }[] = [];
  for (const item of items) {
    const label = dayLabel(item.at);
    const last = groups.at(-1);
    if (last?.label === label) last.items.push(item);
    else groups.push({ label, items: [item] });
  }
  return groups;
}

export function ActivityFeed() {
  const { data, isPending, hasNextPage, fetchNextPage, isFetchingNextPage } = useActivity();
  const [filter, setFilter] = useState<FilterId>("all");
  const match = filters.find((f) => f.id === filter)!.match;
  const groups = data ? groupByDay(data.filter(match)) : [];
  const entrance = useEntrance("activity", groups.length > 0);
  // Rows cascade across day groups: each group starts where the previous one left off.
  const starts = groups.map((_, i) => groups.slice(0, i).reduce((n, g) => n + g.items.length, 0));

  return (
    <>
      <div role="group" aria-label="Filter activity" className="-mx-5 mb-3 flex gap-1.5 overflow-x-auto px-5 pb-1 [scrollbar-width:none]">
        {filters.map((f) => (
          <button
            key={f.id}
            type="button"
            aria-pressed={filter === f.id}
            onClick={() => setFilter(f.id)}
            className={cn(
              "h-11 shrink-0 rounded-full border px-3.5 text-[14px] font-medium transition-[background-color,border-color,color,transform] duration-150",
              press,
              filter === f.id ? "border-ink bg-ink text-bg" : "border-line bg-surface text-muted hover:text-ink",
            )}
          >
            {f.label}
          </button>
        ))}
      </div>

      {isPending ? (
        <div aria-busy="true" aria-label="Loading activity" className="space-y-6">
          <Skeleton className="h-52 rounded-card" />
          <Skeleton className="h-36 rounded-card" />
        </div>
      ) : groups.length ? (
        <div className="space-y-6">
          {groups.map((g, i) => (
            <section key={g.label}>
              <SectionTitle>{g.label}</SectionTitle>
              <ListGroup className={entrance} style={entrance && ({ "--stagger-from": starts[i] } as CSSProperties)}>
                {g.items.map((item) => (
                  <ActivityRow key={item.id} item={item} time="clock" />
                ))}
              </ListGroup>
            </section>
          ))}
        </div>
      ) : (
        <EmptyState icon={Inbox} title={filter === "blocked" ? "Nothing blocked" : "Nothing here yet"}>
          {filter === "blocked" ? "Anything Lune is stopped from sending shows up here." : "Payments, swaps and rule runs show up here."}
        </EmptyState>
      )}
      {hasNextPage && (
        <Button variant="ghost" block className="mt-4" disabled={isFetchingNextPage} onClick={() => void fetchNextPage()}>
          {isFetchingNextPage ? "Loading…" : "Show older"}
        </Button>
      )}
    </>
  );
}
