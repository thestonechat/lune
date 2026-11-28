"use client";

import type { ReactNode } from "react";
import { useHydrated } from "@/hooks/use-hydrated";
import { useMe } from "@/hooks/use-me";
import { Stagger } from "@/components/ui/stagger";

/** Home's card stack. Cascades in once, when the loading cover lifts (the gate shows until `me` is known; read after hydration, it may be cached). */
export function HomeCards({ children }: { children: ReactNode }) {
  const { data: me } = useMe();
  const hydrated = useHydrated();
  return (
    <Stagger id="home" ready={hydrated && !!me} className="space-y-4">
      {children}
    </Stagger>
  );
}
