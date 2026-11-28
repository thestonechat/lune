import type { Approval } from '@lune/core/contracts';
import { QUOTE_ERRORS, useDebounced, useSecondsLeft, type QuoteView, type SwapProposal, type SwapQuote, type SwapQuoteRequest } from '@lune/ui/wallet';
import { keepPreviousData, useQuery, useQueryClient } from '@tanstack/react-query';
import { useCallback, useEffect } from 'react';
import { api } from '@/lib/api/client';
import { ApiRequestError } from '@/lib/api/http';
import { approvalKeys, queries, swapKeys } from '@/lib/queries';

/** Fresh on every visit: balances change with every swap, also ones whose screen was left mid-signature. */
export const useSwapTokens = () => useQuery({ ...queries.swapTokens(api), refetchOnMount: 'always' });

/**
 * The live quote for the form: asked once typing settles, kept on screen (dimmed) while the next amount's loads, and
 * re-priced in the background before it expires: the old numbers stay until the new ones land, never an "expired"
 * state. `paused` (the review sheet is up) freezes it: the approval was made from that quote.
 */
export function useSwapQuote(request: SwapQuoteRequest | null, paused: boolean): QuoteView {
  const debounced = useDebounced(request);
  const settled = request ? debounced : null;
  const query = useQuery({ ...queries.swapQuote(api, settled), enabled: !paused, placeholderData: keepPreviousData });
  const data = request ? query.data : undefined;
  const secondsLeft = useSecondsLeft(data?.expiresAt ?? null);
  const typing = request !== settled;
  const fresh = query.isFetching && (query.isPlaceholderData || !query.data);

  // A popup left open behind other windows can have its timers throttled: ask again the moment a quote is seen to run out.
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
    error: settled && query.isError && !query.isFetching ? quoteError(query.error) : null,
    secondsLeft,
    totalSeconds: data ? Math.max(1, Math.round((Date.parse(data.expiresAt) - query.dataUpdatedAt) / 1000)) : 0,
    refresh: () => void refetch(),
  };
}

/** A refused pair (no route, or one the server won't trade) says so; anything else is "no price right now". */
const quoteError = (error: Error) =>
  error instanceof ApiRequestError && (error.code === 'not_found' || error.code === 'invalid_request') ? QUOTE_ERRORS.noRoute : QUOTE_ERRORS.unavailable;

/** The quote ran out or the market moved past it: ask again rather than show an error. */
const isOutdatedQuote = (error: unknown) => error instanceof ApiRequestError && (error.code === 'expired' || error.code === 'conflict');

/** Time to review and sign: a quote with less left is re-asked before the approval is made. */
const SIGN_WINDOW_MS = 10_000;

/**
 * Review: turns a quote into the swap approval the owner signs. A quote too close to expiry, or refused as expired or
 * moved, is quietly re-asked once, so the user sees new numbers instead of an error.
 */
export function useProposeSwap(request: SwapQuoteRequest | null) {
  const client = useQueryClient();
  return useCallback(
    async (base: SwapQuote): Promise<SwapProposal<Approval>> => {
      if (!request) throw new Error('Enter an amount first.');
      const fresh = () => client.fetchQuery({ ...queries.swapQuote(api, request), staleTime: 0 });
      let quote = Date.parse(base.expiresAt) - Date.now() > SIGN_WINDOW_MS ? base : await fresh();
      try {
        return { quote, approval: await api.createSwap({ quoteId: quote.quoteId }) };
      } catch (error) {
        if (!isOutdatedQuote(error)) throw error;
        quote = await fresh();
        return { quote, approval: await api.createSwap({ quoteId: quote.quoteId }) };
      }
    },
    [client, request],
  );
}

/** After a swap: balances, the picker and quotes are out of date (the approval hook refreshes the wallet and activity). */
export function useSwapSettled() {
  const client = useQueryClient();
  return useCallback(() => void client.invalidateQueries({ queryKey: swapKeys.all }), [client]);
}

/** A review closed without signing: withdraw its approval so it doesn't wait on Home. */
export function useWithdrawSwap() {
  const client = useQueryClient();
  return useCallback(
    (approvalId: string) =>
      void api
        .rejectApproval(approvalId)
        .catch(() => undefined)
        .then(() => client.invalidateQueries({ queryKey: approvalKeys.all })),
    [client],
  );
}
