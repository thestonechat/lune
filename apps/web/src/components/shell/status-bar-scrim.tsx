"use client";

import { useEffect, useRef } from "react";

/**
 * The installed app's status bar is translucent (black-translucent), so content scrolled up would run under the clock
 * and the Dynamic Island. Once the page scrolls, this frosts that band, like a native bar. Zero height wherever
 * `safe-area-inset-top` is 0 (browsers, Android, landscape).
 */
export function StatusBarScrim() {
  const band = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const onScroll = () => band.current?.toggleAttribute("data-scrolled", window.scrollY > 4);
    onScroll();
    window.addEventListener("scroll", onScroll, { passive: true });
    return () => window.removeEventListener("scroll", onScroll);
  }, []);
  return (
    <div
      ref={band}
      aria-hidden
      className="pointer-events-none fixed inset-x-0 top-0 z-40 h-[env(safe-area-inset-top)] bg-bg/90 opacity-0 backdrop-blur-xl transition-opacity duration-150 data-scrolled:opacity-100"
    />
  );
}
