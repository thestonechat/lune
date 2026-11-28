"use client";

import type { HistoryRange } from "@lune/core/contracts";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useCallback } from "react";
import { marketQueries } from "@/lib/queries";

/** A token's chart for one range. Switching ranges keeps the previous chart on screen (dimmed) until the next one lands. */
export function useTokenHistory(mint: string, range: HistoryRange) {
  return useQuery({
    ...marketQueries.history(mint, range),
    placeholderData: (previous, query) => (query?.queryKey[2] === mint ? previous : undefined),
  });
}

/** Warms a range on hover / touch, so tapping its tab morphs straight away. */
export function usePrefetchHistory(mint: string) {
  const qc = useQueryClient();
  return useCallback((range: HistoryRange) => void qc.prefetchQuery(marketQueries.history(mint, range)), [qc, mint]);
}
