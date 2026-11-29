"use client";

import { useEffect, useRef, type RefObject } from "react";

/**
 * The installed app's status bar is translucent (black-translucent), so content scrolled up would run under the clock
 * and the Dynamic Island. Once the screen's scroller moves, this frosts that band, like a native bar. Zero height
 * wherever `safe-area-inset-top` is 0 (browsers, Android, landscape).
 */
export function StatusBarScrim({ scroller }: { scroller: RefObject<HTMLElement | null> }) {
  const band = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const el = scroller.current;
    if (!el) return;
    const onScroll = () => band.current?.toggleAttribute("data-scrolled", el.scrollTop > 4);
    onScroll();
    el.addEventListener("scroll", onScroll, { passive: true });
    return () => el.removeEventListener("scroll", onScroll);
  }, [scroller]);
  return (
    <div
      ref={band}
      aria-hidden
      className="pointer-events-none fixed inset-x-0 top-0 z-40 h-[env(safe-area-inset-top)] bg-bg/90 opacity-0 backdrop-blur-xl transition-opacity duration-150 data-scrolled:opacity-100"
    />
  );
}
