"use client";

import { useReducedMotion } from "motion/react";
import { usePathname } from "next/navigation";
import { useLayoutEffect, useRef, type ReactNode, type RefObject } from "react";
import { pageIn } from "@/components/ui/motion";
import { useHydrated } from "@/hooks/use-hydrated";

/** Routes that place fixed UI inside the page (the chat): a transform on an ancestor would move it for the fade's duration. */
const still = (pathname: string) => pathname === "/ask";

/** Fades the new route's content in on every navigation. The new page commits under it, so nothing waits on it. */
function OnRouteChange({ target }: { target: RefObject<HTMLDivElement | null> }) {
  const pathname = usePathname();
  const reduce = useReducedMotion();
  const last = useRef(pathname);
  useLayoutEffect(() => {
    if (last.current === pathname) return;
    last.current = pathname;
    if (!reduce && !still(pathname)) target.current?.animate([...pageIn.keyframes], pageIn.options);
  }, [pathname, reduce, target]);
  return null;
}

/**
 * Wraps a layout's routes. It lives in the layout, above every route React keeps hidden in an Activity, so those
 * never animate on their own: one fade per navigation, back/forward included. The first paint does not animate.
 */
export function PageTransition({ children }: { children: ReactNode }) {
  const ref = useRef<HTMLDivElement>(null);
  // URL data: read only after hydration so the layout stays in the prerendered shell.
  const hydrated = useHydrated();
  return (
    <div ref={ref}>
      {children}
      {hydrated && <OnRouteChange target={ref} />}
    </div>
  );
}
