"use client";

import { Gauge } from "lucide-react";
import { useAllowance } from "@/hooks/use-allowance";
import { EmptyState } from "@/components/ui/empty-state";
import { Skeleton } from "@/components/ui/skeleton";
import { AllowanceEditor } from "./allowance-editor";
import { AllowanceOverview } from "./allowance-overview";

export function AllowanceScreen() {
  const { data: allowance, isPending } = useAllowance();
  if (isPending)
    return (
      <div className="space-y-6" aria-busy="true">
        <Skeleton className="h-72 rounded-card" />
        <Skeleton className="h-64 rounded-card" />
      </div>
    );
  if (!allowance)
    return (
      <EmptyState icon={Gauge} title="No daily limit yet">
        Set one so Lune can pay on its own.
      </EmptyState>
    );
  return (
    <div className="space-y-7">
      <AllowanceOverview allowance={allowance} />
      <AllowanceEditor allowance={allowance} />
    </div>
  );
}
