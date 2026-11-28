import { useLayoutEffect, useRef, useState } from "react";

/** A first appearance counts up from 90% of the value: a gentle settle, not a slot machine. */
const MOUNT_FROM = 0.9;

const easeOut = (t: number) => 1 - (1 - t) ** 3;

/**
 * The number to display for `value`, ticking toward it (ease-out) on mount and whenever it changes, from wherever the
 * display currently is. Server and first render show the final value (no hydration mismatch); the count starts in a
 * layout effect, before the browser paints. Reduced motion gets the final value straight away.
 */
export function useTickUp(value: number, { durationMs = 600 }: { durationMs?: number } = {}): number {
  const [shown, setShown] = useState(value);
  const displayed = useRef<number | null>(null);

  useLayoutEffect(() => {
    const show = (n: number) => {
      displayed.current = n;
      setShown(n);
    };
    const from = displayed.current ?? value * MOUNT_FROM;
    if (from === value || !Number.isFinite(from) || matchMedia("(prefers-reduced-motion: reduce)").matches) {
      show(value);
      return;
    }
    show(from);
    const start = performance.now();
    let frame = requestAnimationFrame(function step(now) {
      const t = Math.min(1, (now - start) / durationMs);
      show(from + (value - from) * easeOut(t));
      if (t < 1) frame = requestAnimationFrame(step);
    });
    return () => cancelAnimationFrame(frame);
  }, [value, durationMs]);

  return shown;
}
