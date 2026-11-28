"use client";

import { QUOTE_ERRORS, useDebounced, useSecondsLeft, type QuoteView, type SwapProposal, type SwapQuote, type SwapQuoteRequest } from "@lune/ui/wallet";
import { keepPreviousData, useQuery, useQueryClient } from "@tanstack/react-query";
import { useCallback, useEffect } from "react";
import { api, isApiError } from "@/lib/api/client";
import type { Approval } from "@/lib/api/types";
import { queryKeys, swapQueries } from "@/lib/queries";

/** Fresh on every visit: balances change with every swap, also ones whose screen was left mid-signature. */
export const useSwapTokens = () => useQuery({ ...swapQueries.tokens(), refetchOnMount: "always" });

/** Time to review and sign: a quote with less left is re-asked before the approval is made. */
const SIGN_WINDOW_MS = 10_000;

/**
 * The live quote for the form: asked once typing settles, kept on screen (dimmed) while the next amount's loads, and
 * re-priced in the background before it expires: the old numbers stay until the new ones land, never an "expired"
 * state. `paused` (the review sheet is up) freezes it: the approval was made from that quote.
 */
export function useSwapQuote(request: SwapQuoteRequest | null, paused: boolean): QuoteView {
  const debounced = useDebounced(request);
  const settled = request ? debounced : null;
  const query = useQuery({ ...swapQueries.quote(settled), enabled: !paused, placeholderData: keepPreviousData });
  const data = request ? query.data : undefined;
  const secondsLeft = useSecondsLeft(data?.expiresAt ?? null);
  const typing = request !== settled;
  const fresh = query.isFetching && (query.isPlaceholderData || !query.data);

  // A timer the browser throttled (a backgrounded tab) can let a quote run out: ask again the moment that's seen.
  const { refetch, isFetching, isError } = query;
  const ranOut = secondsLeft === 0 && !paused && !isFetching && !isError;
  useEffect(() => {
    if (ranOut) void refetch();
  }, [ranOut, refetch]);

  return {
    data,
    loading: !!request && (typing || fresh),
    refreshing: !!request && query.isFetching && !fresh,
    stale: typing || query.isPlaceholderData,
    error: settled && query.isError && !query.isFetching ? (isRefusedPair(query.error) ? QUOTE_ERRORS.noRoute : QUOTE_ERRORS.unavailable) : null,
    secondsLeft,
    totalSeconds: data ? Math.max(1, Math.round((Date.parse(data.expiresAt) - query.dataUpdatedAt) / 1000)) : 0,
    refresh: () => void refetch(),
  };
}

/** No route, or a pair the server won't trade (any pair the form allows that the pool doesn't): "No route for this pair". */
const isRefusedPair = (error: unknown) => isApiError(error, "not_found") || isApiError(error, "invalid_request");

/** The quote ran out or the market moved past it: ask again rather than show an error. */
export const isOutdatedQuote = (error: unknown) => isApiError(error, "expired") || isApiError(error, "conflict");

/**
 * Review: turns a quote into the swap approval the owner signs. A quote too close to expiry, or refused as expired or
 * moved, is quietly re-asked once, so the user sees new numbers instead of an error.
 */
export function useProposeSwap(request: SwapQuoteRequest | null) {
  const qc = useQueryClient();
  return useCallback(
    async (base: SwapQuote): Promise<SwapProposal<Approval>> => {
      if (!request) throw new Error("Enter an amount first.");
      const fresh = () => qc.fetchQuery({ ...swapQueries.quote(request), staleTime: 0 });
      let quote = Date.parse(base.expiresAt) - Date.now() > SIGN_WINDOW_MS ? base : await fresh();
      try {
        return { quote, approval: await api.createSwap({ quoteId: quote.quoteId }) };
      } catch (error) {
        if (!isOutdatedQuote(error)) throw error;
        quote = await fresh();
        return { quote, approval: await api.createSwap({ quoteId: quote.quoteId }) };
      }
    },
    [qc, request],
  );
}

/** After a swap: balances, the picker and quotes are all out of date (the wallet and activity refresh with the approval). */
export function useSwapSettled() {
  const qc = useQueryClient();
  return useCallback(() => void qc.invalidateQueries({ queryKey: queryKeys.swap.all }), [qc]);
}

/** An approval made for a review that was closed unsigned: withdrawn, so it doesn't wait on Home. */
export function useWithdrawSwap() {
  const qc = useQueryClient();
  return useCallback(
    (approvalId: string) =>
      void api
        .rejectApproval(approvalId)
        .catch(() => undefined)
        .then(() => qc.invalidateQueries({ queryKey: queryKeys.approvals.all })),
    [qc],
  );
}
