import { X } from "lucide-react";
import Link from "next/link";
import type { ReactNode } from "react";
import { Wordmark } from "@/components/ui/lune-mark";
import { Screen } from "@/components/ui/screen";
import { Skeleton } from "@/components/ui/skeleton";

/**
 * Standalone frame for /approve/[id]: wordmark + close, no tab bar (opened from links, notifications, the extension).
 * Its bodies clear the home indicator themselves (sticky actions, outcome), so the column adds no bottom inset.
 */
export function ApprovalShell({ children }: { children: ReactNode }) {
  return (
    <Screen tabbed={false} footer className="flex min-h-dvh flex-col">
      <header className="flex min-h-11 items-center justify-between pt-2">
        <Link href="/" aria-label="Lune home" className="-ml-1 inline-flex min-h-11 items-center px-1">
          <Wordmark className="text-[28px]" />
        </Link>
        <Link href="/" aria-label="Close" className="-mr-2.5 inline-flex size-11 items-center justify-center rounded-full text-muted transition-colors hover:bg-surface-2 hover:text-ink">
          <X className="size-6" aria-hidden />
        </Link>
      </header>
      {children}
    </Screen>
  );
}

export function ApprovalSkeletonBody() {
  return (
    <div aria-busy="true" aria-label="Loading request" className="space-y-4 pt-8">
      <div className="flex flex-col items-center gap-3 pb-4">
        <Skeleton className="h-3 w-32" />
        <Skeleton className="h-8 w-40" />
        <Skeleton className="h-16 w-56" />
      </div>
      <Skeleton className="h-40 rounded-card" />
      <Skeleton className="h-28 rounded-card" />
      <Skeleton className="h-36 rounded-card" />
    </div>
  );
}

export function ApprovalSkeleton() {
  return (
    <ApprovalShell>
      <ApprovalSkeletonBody />
    </ApprovalShell>
  );
}
