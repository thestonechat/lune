"use client";

import { useQueryClient } from "@tanstack/react-query";
import { RefreshCw } from "lucide-react";
import { useEffect, useRef } from "react";

const THRESHOLD = 72;

/** Browsers have their own pull-to-refresh (a reload); only the installed app needs this one. */
const installed = () => matchMedia("(display-mode: standalone)").matches || (navigator as { standalone?: boolean }).standalone === true;

/**
 * Pull down at the top of the page to refetch what's on screen (the active queries). It rides iOS's own rubber
 * band: listeners are passive and the page is never moved, only the indicator in the gap follows the finger.
 */
export function PullToRefresh() {
  const qc = useQueryClient();
  const ring = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const el = ring.current;
    if (!el || !installed()) return;
    let start: { x: number; y: number } | null = null;
    let pull = 0;
    let busy = false;
    const paint = (px: number, settle = false) => {
      const k = Math.min(px / THRESHOLD, 1);
      el.style.transition = settle ? "opacity 150ms, transform 150ms" : "none";
      el.style.opacity = String(k);
      el.style.transform = `translateY(${k * 12}px) scale(${0.6 + 0.4 * k}) rotate(${k * 270}deg)`;
    };
    const onStart = (e: TouchEvent) => {
      const t = e.touches[0];
      // Not mid-refresh, at the very top, one finger, and no sheet open (it locks the body's scroll).
      start = !busy && t && e.touches.length === 1 && window.scrollY <= 0 && document.body.style.overflow !== "hidden" ? { x: t.clientX, y: t.clientY } : null;
      pull = 0;
    };
    const onMove = (e: TouchEvent) => {
      const t = e.touches[0];
      if (!start || !t) return;
      const dx = Math.abs(t.clientX - start.x);
      pull = t.clientY - start.y;
      if (window.scrollY > 0 || (pull < dx && dx > 10)) return onCancel(); // a scroll or a sideways swipe
      paint(Math.max(0, pull));
    };
    const onCancel = () => {
      start = null;
      paint(0, true);
    };
    const onEnd = async () => {
      if (!start) return;
      if (pull < THRESHOLD) return onCancel();
      start = null;
      busy = true;
      navigator.vibrate?.(8);
      el.dataset.busy = "";
      // Held for a beat at least, so a fast answer still reads as "refreshed" instead of a flicker.
      await Promise.all([qc.refetchQueries({ type: "active" }).catch(() => undefined), new Promise((r) => setTimeout(r, 450))]);
      delete el.dataset.busy;
      busy = false;
      paint(0, true);
    };
    const listeners = { touchstart: onStart, touchmove: onMove, touchend: onEnd, touchcancel: onCancel } as const;
    for (const [type, fn] of Object.entries(listeners)) window.addEventListener(type, fn as EventListener, { passive: true });
    return () => {
      for (const [type, fn] of Object.entries(listeners)) window.removeEventListener(type, fn as EventListener);
    };
  }, [qc]);

  return (
    <div
      ref={ring}
      aria-hidden
      className="group pointer-events-none fixed top-[max(env(safe-area-inset-top),12px)] left-1/2 z-30 -ml-5 inline-flex size-10 items-center justify-center rounded-full border border-line bg-surface text-accent opacity-0"
    >
      <RefreshCw className="size-[18px] group-data-busy:animate-spin" />
    </div>
  );
}
