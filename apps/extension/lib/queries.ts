/**
 * Query-key factories + query definitions, one block per domain. Framework-agnostic on purpose: plain
 * `{ queryKey, queryFn }` objects over an injected `LuneApi`, so they can move to a shared package for the web app.
 */
import type { Approval, ApprovalStatus, HistoryRange } from '@lune/core/contracts';
import type { SwapQuote, SwapQuoteRequest } from '@lune/ui/wallet';
import { queryOptions, skipToken } from '@tanstack/react-query';
import type { LuneApi } from '@/lib/api/client';
import { ApiRequestError } from '@/lib/api/http';

/** Lock state, mirrored from the background over messaging (not the server). */
export const vaultKeys = { all: ['vault'] as const, status: ['vault', 'status'] as const, touchId: ['vault', 'touch-id'] as const };

export const walletKeys = {
  all: ['wallet'] as const,
  overview: () => [...walletKeys.all, 'overview'] as const,
};

export const activityKeys = {
  all: ['activity'] as const,
  list: () => [...activityKeys.all, 'list'] as const,
};

export const contactKeys = {
  all: ['contacts'] as const,
  list: () => [...contactKeys.all, 'list'] as const,
  check: (address: string) => [...contactKeys.all, 'check', address] as const,
};

/** The contact save the confirm frame is asked to confirm (over messaging). Not a server domain: it is never carried between pages. */
export const contactSaveKeys = {
  detail: (approvalId: string) => ['contact-save', approvalId] as const,
};

export const approvalKeys = {
  all: ['approvals'] as const,
  list: (status?: ApprovalStatus) => [...approvalKeys.all, 'list', status ?? 'all'] as const,
  detail: (id: string) => [...approvalKeys.all, 'detail', id] as const,
};

export const allowanceKeys = {
  all: ['allowance'] as const,
  current: () => [...allowanceKeys.all, 'current'] as const,
};

export const ruleKeys = {
  all: ['rules'] as const,
  list: () => [...ruleKeys.all, 'list'] as const,
};

export const pairingKeys = {
  all: ['pairing'] as const,
  detail: (id: string) => [...pairingKeys.all, 'detail', id] as const,
};

export const agentKeys = {
  all: ['agent'] as const,
  conversation: () => [...agentKeys.all, 'conversation'] as const,
};

/** Not in `serverDomains`: a quote is a POST, and the 5s live-data beat must not re-price it. Invalidate after a swap. */
export const swapKeys = {
  all: ['swap'] as const,
  tokens: () => [...swapKeys.all, 'tokens'] as const,
  quote: (request: SwapQuoteRequest | null) => [...swapKeys.all, 'quote', request] as const,
};

/** Public price history per token and range; carried between pages so a token screen opens on its last chart. */
export const marketKeys = {
  all: ['market'] as const,
  history: (mint: string, range: HistoryRange) => [...marketKeys.all, 'history', mint, range] as const,
};

/** How long a range's chart is fresh: about one candle (1-minute candles for the hour, 15 for the day, then hours). */
const HISTORY_FRESH: Record<HistoryRange, number> = { '1h': 60_000, '1d': 120_000, '1w': 600_000, '1m': 1_800_000 };

/** Worth asking again: offline (fetch's TypeError) or the server hiccuped; never a refusal or the mock's own errors. */
const isRetryable = (error: Error) => error instanceof TypeError || (error instanceof ApiRequestError && (error.status >= 500 || error.code === 'rate_limited'));

const untilRequote = (quote: SwapQuote) => Date.parse(quote.expiresAt) - Date.now() - 2_000;

export const queries = {
  wallet: (api: LuneApi) => ({ queryKey: walletKeys.overview(), queryFn: () => api.getWallet() }),
  activity: (api: LuneApi) => ({ queryKey: activityKeys.list(), queryFn: () => api.listActivity() }),
  contacts: (api: LuneApi) => ({ queryKey: contactKeys.list(), queryFn: () => api.listContacts() }),
  approvals: (api: LuneApi, status?: ApprovalStatus) => ({ queryKey: approvalKeys.list(status), queryFn: () => api.listApprovals(status) }),
  approval: (api: LuneApi, id: string) => ({ queryKey: approvalKeys.detail(id), queryFn: () => api.getApproval(id) }),
  allowance: (api: LuneApi) => ({ queryKey: allowanceKeys.current(), queryFn: () => api.getAllowance() }),
  pairing: (api: LuneApi, id: string) => ({ queryKey: pairingKeys.detail(id), queryFn: () => api.getPairing(id) }),
  rules: (api: LuneApi) => ({ queryKey: ruleKeys.list(), queryFn: () => api.listRules() }),
  /** The short ranges keep moving while they're on screen; the long ones only refresh when they go stale. */
  tokenHistory: (api: LuneApi, mint: string, range: HistoryRange) =>
    queryOptions({
      queryKey: marketKeys.history(mint, range),
      queryFn: () => api.getTokenHistory(mint, range),
      staleTime: HISTORY_FRESH[range],
      refetchInterval: range === '1h' || range === '1d' ? HISTORY_FRESH[range] : false,
      retry: (failures, error) => failures < 2 && isRetryable(error),
    }),
  swapTokens: (api: LuneApi) => ({ queryKey: swapKeys.tokens(), queryFn: () => api.listSwapTokens(), staleTime: 30_000 }),
  /**
   * Good until `expiresAt`: re-prices itself ~2s before, so the quote on screen can always be signed. A hiccup is
   * retried and then re-tried calmly; a refused pair (or the mock's) is final. null = nothing to price yet.
   */
  swapQuote: (api: LuneApi, request: SwapQuoteRequest | null) =>
    queryOptions({
      queryKey: swapKeys.quote(request),
      queryFn: request ? () => api.quoteSwap(request) : skipToken,
      staleTime: (q) => (q.state.data ? Math.max(0, untilRequote(q.state.data)) : 0),
      retry: (failures, error) => failures < 3 && isRetryable(error),
      refetchInterval: (q) =>
        q.state.status === 'error' ? (q.state.error && isRetryable(q.state.error) ? 10_000 : false) : q.state.data ? Math.max(1_000, untilRequote(q.state.data)) : false,
      refetchOnWindowFocus: true,
    }),
};

/** `select` for the pending subset of the full approvals list — one request serves Home and the Approvals screen. */
export const pendingOnly = (approvals: Approval[]): Approval[] => approvals.filter((a) => a.status === 'pending');

/** Every server-backed domain — invalidated together when the server says something changed. */
export const serverDomains = [walletKeys.all, activityKeys.all, contactKeys.all, approvalKeys.all, allowanceKeys.all, ruleKeys.all, pairingKeys.all] as const;
