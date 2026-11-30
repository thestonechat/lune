"use client";

import { useEndEditingWhenIdle } from "@lune/ui/focus";
import { QueryClientProvider } from "@tanstack/react-query";
import { MotionConfig } from "motion/react";
import { usePathname, useRouter } from "next/navigation";
import { Suspense, use, useEffect, useState, type ReactNode } from "react";
import { browser } from "react-dom";
import { prefetchScreens, prefetchStartup } from "@/lib/prefetch";
import { makeQueryClient, persistCache } from "@/lib/query-client";
import { registerServiceWorker } from "@/lib/service-worker";
import { useKeyboardGuard } from "./keyboard";
import { ViewportDebug } from "./viewport-debug";

/**
 * Browser-only from here down: the server sends every route as the same empty shell and nothing is hydrated, so the
 * first thing drawn is the screen itself, already filled from the cache of the last launch (lib/query-client.ts).
 */
function App({ children }: { children: ReactNode }) {
  use(browser("Lune renders from this device's session and cache"));
  const router = useRouter();
  const [client] = useState(makeQueryClient);
  // No text field stays focused once nobody is typing in it: iOS offers Shake to Undo while one is (see @lune/ui/focus).
  useEndEditingWhenIdle(usePathname());
  // The iOS keyboard: hides the tab bar while it's up, and leaves no window offset behind once it's gone.
  useKeyboardGuard();
  useEffect(() => registerServiceWorker(client), [client]);
  // Behind that first frame: keep the saved cache current, refresh what Home and the tabs show, and fetch every
  // screen's shell so no tap waits on the server.
  useEffect(() => {
    prefetchScreens(router);
    prefetchStartup(client);
    return persistCache(client);
  }, [client, router]);
  return (
    <QueryClientProvider client={client}>
      <MotionConfig reducedMotion="user">{children}</MotionConfig>
      <ViewportDebug />
    </QueryClientProvider>
  );
}

export function Providers({ children }: { children: ReactNode }) {
  return (
    <Suspense fallback={null}>
      <App>{children}</App>
    </Suspense>
  );
}
