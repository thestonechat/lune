import { Skeleton } from "@/components/ui/skeleton";

export function ContactSkeleton() {
  return (
    <div aria-busy="true">
      <div className="flex flex-col items-center pt-2 pb-6">
        <Skeleton className="size-[88px] rounded-full" />
        <Skeleton className="mt-4 h-10 w-40" />
        <Skeleton className="mt-2 h-6 w-24 rounded-full" />
      </div>
      <div className="space-y-4">
        <Skeleton className="h-16 rounded-card" />
        <Skeleton className="h-32 rounded-card" />
        <Skeleton className="h-28 rounded-card" />
      </div>
    </div>
  );
}
