"use client";

import type { ReactNode } from "react";
import { useMe } from "@/hooks/use-me";
import { Stagger } from "@/components/ui/stagger";

/** Home's card stack. Cascades in once, when the loading cover lifts (the gate shows until `me` is known, possibly from the cache). */
export function HomeCards({ children }: { children: ReactNode }) {
  const { data: me } = useMe();
  return (
    <Stagger id="home" ready={!!me} className="space-y-4">
      {children}
    </Stagger>
  );
}
