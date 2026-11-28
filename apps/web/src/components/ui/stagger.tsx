"use client";

import { useEffect, useState, type ReactNode } from "react";
import { cn } from "./cn";
import { stagger } from "./motion";

const played = new Set<string>();

/**
 * The `.stagger` class for a list's first showing in this app session, once it has items (`ready`). Revisits,
 * refetches and rows added later render still: the class is dropped as soon as the cascade is over.
 */
export function useEntrance(id: string, ready: boolean) {
  const [play, setPlay] = useState(() => !played.has(id));
  useEffect(() => {
    if (!play || !ready) return;
    played.add(id);
    const t = setTimeout(() => setPlay(false), stagger.totalMs);
    return () => clearTimeout(t);
  }, [id, play, ready]);
  return play && ready ? "stagger" : undefined;
}

/** A div whose children cascade in on first showing (see useEntrance). */
export function Stagger({ id, ready = true, className, children }: { id: string; ready?: boolean; className?: string; children: ReactNode }) {
  return <div className={cn(className, useEntrance(id, ready))}>{children}</div>;
}
