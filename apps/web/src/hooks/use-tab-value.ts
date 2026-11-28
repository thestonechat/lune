"use client";

import { useCallback, useMemo, useSyncExternalStore } from "react";
import { readTab, subscribeTab, writeTab } from "@/lib/tab-storage";

/** A JSON value in this tab's sessionStorage (lib/tab-storage.ts); `undefined` until hydrated, since the server can't see it. */
export function useTabValue<T>(key: string) {
  const raw = useSyncExternalStore(subscribeTab, () => readTab(key), () => undefined);
  const value = useMemo(() => (raw === undefined ? undefined : raw === null ? null : (JSON.parse(raw) as T)), [raw]);
  const setValue = useCallback((next: T | null) => writeTab(key, next), [key]);
  return [value, setValue] as const;
}
