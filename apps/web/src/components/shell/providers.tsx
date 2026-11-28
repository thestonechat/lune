"use client";

import { PersistQueryClientProvider } from "@tanstack/react-query-persist-client";
import { MotionConfig } from "motion/react";
import { useState, type ReactNode } from "react";
import { prefetchStartup } from "@/lib/prefetch";
import { makeQueryClient, persistOptions } from "@/lib/query-client";

export function Providers({ children }: { children: ReactNode }) {
  const [client] = useState(makeQueryClient);
  const [persist] = useState(persistOptions);
  // Restored data paints at once but counts as stale: every screen revalidates it on mount, and the essentials
  // are fetched right away (before the screens subscribe, so their fetches join these).
  const restored = () => {
    void client.invalidateQueries({ refetchType: "none" });
    prefetchStartup(client);
  };
  return (
    <PersistQueryClientProvider client={client} persistOptions={persist} onSuccess={restored} onError={restored}>
      <MotionConfig reducedMotion="user">{children}</MotionConfig>
    </PersistQueryClientProvider>
  );
}
