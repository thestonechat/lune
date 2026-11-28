"use client";

import { useActivity } from "@/hooks/use-activity";
import { ActivityRow } from "@/components/activity/activity-row";
import { SectionTitle } from "@/components/ui/card";
import { ListGroup } from "@/components/ui/list";
import { PrefetchLink } from "@/components/ui/prefetch-link";
import { Skeleton } from "@/components/ui/skeleton";

export function RecentActivity() {
  const { data, isPending } = useActivity();
  return (
    <section>
      <SectionTitle
        action={
          <PrefetchLink href="/activity" className="inline-flex min-h-11 items-center px-1 text-[14px] font-medium text-accent">
            See all
          </PrefetchLink>
        }
      >
        Recent
      </SectionTitle>
      {isPending ? (
        <Skeleton className="h-64 rounded-card" />
      ) : (
        !!data?.length && (
          <ListGroup>
            {data.slice(0, 4).map((item) => (
              <ActivityRow key={item.id} item={item} />
            ))}
          </ListGroup>
        )
      )}
    </section>
  );
}
