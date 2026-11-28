"use client";

import { useCallback, useLayoutEffect, useRef, useState } from "react";

const NEAR_BOTTOM = 48;

/**
 * Follows new content while the reader is at the bottom. Any upward scroll detaches at once (our own scrolls only
 * ever move down), and only scrolling back near the bottom re-attaches — content growth never changes it.
 */
export function useStickToBottom() {
  const scrollRef = useRef<HTMLDivElement>(null);
  const contentRef = useRef<HTMLDivElement>(null);
  const stuck = useRef(true);
  const [detached, setDetached] = useState(false);

  const setStuck = useCallback((next: boolean) => {
    stuck.current = next;
    setDetached(!next);
  }, []);

  const toBottom = useCallback(() => {
    const el = scrollRef.current;
    if (el) el.scrollTo({ top: el.scrollHeight, behavior: "instant" });
  }, []);

  useLayoutEffect(() => {
    const el = scrollRef.current;
    const content = contentRef.current;
    if (!el || !content) return;
    toBottom();
    let lastTop = el.scrollTop;
    const onScroll = () => {
      const top = el.scrollTop;
      const gap = el.scrollHeight - top - el.clientHeight;
      // Moving up away from the bottom detaches (a clamp after content shrinks stays at gap 0, so it doesn't).
      if (top < lastTop - 1 && gap > 4) setStuck(false);
      else if (gap < NEAR_BOTTOM) setStuck(true);
      lastTop = top;
    };
    const ro = new ResizeObserver(() => {
      if (!stuck.current) return;
      toBottom();
      lastTop = el.scrollTop;
    });
    ro.observe(content);
    ro.observe(el);
    el.addEventListener("scroll", onScroll, { passive: true });
    return () => {
      ro.disconnect();
      el.removeEventListener("scroll", onScroll);
    };
  }, [toBottom, setStuck]);

  /** Re-attach (after sending, or the "latest" button). */
  const pin = useCallback(() => {
    setStuck(true);
    toBottom();
  }, [setStuck, toBottom]);

  return { scrollRef, contentRef, detached, pin };
}
