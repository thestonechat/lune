import type { ReactNode } from "react";
import { Wordmark } from "@/components/ui/lune-mark";
import { Screen } from "@/components/ui/screen";
import { Skeleton } from "@/components/ui/skeleton";

/** Standalone, centered column for adding a device: the phone side of "Add to phone", and /link. */
export function PairShell({ children, eyebrow = "Add to phone" }: { children: ReactNode; eyebrow?: string }) {
  return (
    <Screen tabbed={false} className="flex min-h-dvh flex-col">
      <header className="flex min-h-11 items-center pt-2">
        <Wordmark className="text-[28px]" />
      </header>
      {children}
    </Screen>
  );
}

export function PairSkeleton({ eyebrow }: { eyebrow?: string }) {
  return (
    <PairShell eyebrow={eyebrow}>
      <div className="flex flex-1 flex-col items-center pt-14" aria-busy="true" aria-label="Loading pairing">
        <Skeleton className="h-24 w-64" />
        <Skeleton className="mt-8 h-10 w-72" />
        <Skeleton className="mt-3 h-10 w-56" />
        <Skeleton className="mt-8 h-40 w-full rounded-card" />
      </div>
    </PairShell>
  );
}

/** Centered headline block shared by every pairing state. */
export function PairHeading({ title, children }: { title: ReactNode; children?: ReactNode }) {
  return (
    <div className="mt-8 text-center">
      <h1 className="font-display text-[34px] leading-[1.08] tracking-[-0.015em] text-balance">{title}</h1>
      {children && <p className="mx-auto mt-2.5 max-w-80 text-[15px] text-muted text-pretty">{children}</p>}
    </div>
  );
}
