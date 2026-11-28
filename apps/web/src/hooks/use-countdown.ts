"use client";

import { useEffect, useState } from "react";

/** Milliseconds left until `iso`, ticking every second; 0 once passed. */
export function useCountdown(iso: string) {
  const [now, setNow] = useState(() => Date.now());
  const left = Math.max(0, Date.parse(iso) - now);
  const running = left > 0;
  useEffect(() => {
    if (!running) return;
    const t = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(t);
  }, [running]);
  return left;
}

/** 125000 → "2:05". */
export function formatCountdown(ms: number) {
  const s = Math.ceil(ms / 1000);
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`;
}
