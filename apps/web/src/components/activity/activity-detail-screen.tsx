"use client";

import { SearchX } from "lucide-react";
import type { ReactNode } from "react";
import { useActivityItem } from "@/hooks/use-activity";
import { useRouteParam } from "@/hooks/use-route-param";
import { ApiError } from "@/lib/api/errors";
import { ButtonLink } from "@/components/ui/button";
import { EmptyState } from "@/components/ui/empty-state";
import { BackButton, Screen } from "@/components/ui/screen";
import { Skeleton } from "@/components/ui/skeleton";
import { ActivityDetail } from "./activity-detail";
import { BlockedDetail } from "./blocked-detail";

function Frame({ children }: { children: ReactNode }) {
  return (
    <Screen>
      <header className="flex min-h-11 items-center pt-2">
        <BackButton fallback="/activity" />
      </header>
      {children}
    </Screen>
  );
}

export function ActivityDetailSkeleton() {
  return (
    <Frame>
      <div aria-busy="true" aria-label="Loading" className="space-y-4 pt-6">
        <div className="flex flex-col items-center gap-3 pb-4">
          <Skeleton className="size-14 rounded-full" />
          <Skeleton className="h-7 w-44" />
          <Skeleton className="h-14 w-52" />
        </div>
        <Skeleton className="h-72 rounded-card" />
      </div>
    </Frame>
  );
}

export function ActivityDetailScreen() {
  const id = useRouteParam("id");
  const { data: item, error } = useActivityItem(id);
  if (!item && !error) return <ActivityDetailSkeleton />;
  return (
    <Frame>
      {item ? (
        item.type === "blocked" ? (
          <BlockedDetail item={item} />
        ) : (
          <ActivityDetail item={item} />
        )
      ) : (
        <EmptyState
          icon={SearchX}
          title={error instanceof ApiError && error.code === "not_found" ? "We can't find this" : "Couldn't load this"}
          action={
            <ButtonLink href="/activity" variant="secondary" block>
              All activity
            </ButtonLink>
          }
        >
          {error instanceof ApiError && error.code === "not_found" ? "It may have been cleared, or the link is wrong." : error?.message}
        </EmptyState>
      )}
    </Frame>
  );
}
