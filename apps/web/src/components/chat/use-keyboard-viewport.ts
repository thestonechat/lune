"use client";

import { useEffect, useState } from "react";

/**
 * The visible area while the iOS keyboard is up (null when it's down). iOS doesn't resize the layout viewport for
 * the keyboard, so the chat sizes itself to `visualViewport` to keep the composer right above the keys.
 */
export function useKeyboardViewport() {
  const [viewport, setViewport] = useState<{ top: number; height: number } | null>(null);
  useEffect(() => {
    const vv = window.visualViewport;
    if (!vv) return;
    const update = () => {
      const open = Math.abs(vv.scale - 1) < 0.01 && window.innerHeight - vv.height > 120;
      setViewport((prev) => (open ? (prev?.top === vv.offsetTop && prev.height === vv.height ? prev : { top: vv.offsetTop, height: vv.height }) : null));
    };
    update();
    vv.addEventListener("resize", update);
    vv.addEventListener("scroll", update);
    return () => {
      vv.removeEventListener("resize", update);
      vv.removeEventListener("scroll", update);
    };
  }, []);
  return viewport;
}
