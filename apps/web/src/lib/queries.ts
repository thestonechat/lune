/**
 * Query-key factory + query options per domain. Pure (no React), so the extension can reuse it.
 * Freshness lives here, per domain; the client-wide defaults (retry, gcTime, persistence) are in lib/query-client.ts.
 */
import { infiniteQueryOptions, queryOptions, skipToken, type QueryClient, type QueryKey } from "@tanstack/react-query";
import type { HistoryRange } from "@lune/core/contracts";
import type { Timeline } from "@lune/agent/client";
import type { SwapQuoteRequest } from "@lune/ui/wallet";
import { api } from "./api/client";
import { ApiError } from "./api/errors";
import type { ApprovalStatus } from "./api/types";
import { liveUpdates } from "./realtime";

const SECOND = 1000;
const MINUTE = 60 * SECOND;

/** Worth asking again: the server or network hiccuped (not "no route", a bad request or a missing session). */
const isRetryable = (error: unknown) => !(error instanceof ApiError) || error.code === "internal" || error.code === "rate_limited";

export const queryKeys = {
  me: { all: ["me"] as const },
  wallet: { all: ["wallet"] as const, overview: () => [...queryKeys.wallet.all, "overview"] as const },
  activity: { all: ["activity"] as const, list: () => [...queryKeys.activity.all, "list"] as const, detail: (id: string) => [...queryKeys.activity.all, "detail", id] as const },
  contacts: {
    all: ["contacts"] as const,
    list: () => [...queryKeys.contacts.all, "list"] as const,
    lookalike: (address: string) => [...queryKeys.contacts.all, "lookalike", address] as const,
  },
  approvals: {
    all: ["approvals"] as const,
    list: (status?: ApprovalStatus) => [...queryKeys.approvals.all, "list", status ?? "any"] as const,
    detail: (id: string) => [...queryKeys.approvals.all, "detail", id] as const,
    /** Mutation key of approve/reject. */
    decide: (id: string) => [...queryKeys.approvals.all, "decide", id] as const,
  },
  /** An approval's prepared sign request. Not under `approvals`: invalidating those mid-Face-ID must not re-prepare it. */
  ownerSign: { all: ["owner-sign"] as const, prepare: (id: string) => [...queryKeys.ownerSign.all, id] as const },
  allowance: { all: ["allowance"] as const, current: () => [...queryKeys.allowance.all, "current"] as const },
  rules: { all: ["rules"] as const, list: () => [...queryKeys.rules.all, "list"] as const, runs: () => [...queryKeys.rules.all, "runs"] as const },
  pairing: {
    all: ["pairing"] as const,
    detail: (code: string) => [...queryKeys.pairing.all, code] as const,
    status: (claimToken: string) => [...queryKeys.pairing.all, "status", claimToken] as const,
  },
  /** "I already have Lune": the new device's options + poll, and the owner's view of a code. Never persisted. */
  join: {
    all: ["join"] as const,
    options: () => [...queryKeys.join.all, "options"] as const,
    status: (joinToken: string) => [...queryKeys.join.all, "status", joinToken] as const,
    detail: (code: string) => [...queryKeys.join.all, "detail", code] as const,
  },
  /** Ask Lune's conversation as last shown (see chatQueries). */
  chat: { all: ["chat"] as const, timeline: () => [...queryKeys.chat.all, "timeline"] as const },
  /** Balances for the picker, and live, expiring quotes (never persisted). Invalidate `all` after a swap. */
  swap: {
    all: ["swap"] as const,
    tokens: () => [...queryKeys.swap.all, "tokens"] as const,
    quote: (request: SwapQuoteRequest | null) => [...queryKeys.swap.all, "quote", request] as const,
  },
  /** Public price history per token and range (persisted: the token screen opens on its last chart). */
  market: {
    all: ["market"] as const,
    history: (mint: string, range: HistoryRange) => [...queryKeys.market.all, "history", mint, range] as const,
  },
};

const persistedRoots = new Set<unknown>([
  queryKeys.me.all[0],
  queryKeys.wallet.all[0],
  queryKeys.activity.all[0],
  queryKeys.contacts.all[0],
  queryKeys.approvals.all[0],
  queryKeys.allowance.all[0],
  queryKeys.rules.all[0],
  queryKeys.swap.all[0],
  queryKeys.chat.all[0],
  queryKeys.market.all[0],
]);

/**
 * What is saved for the next launch: plain server data only. Never sign requests, pairing claims or passkey options
 * (challenges, one-time sessions), nor lookalike verdicts (a security check is always asked fresh) or swap quotes
 * (they expire within seconds).
 */
export const isPersisted = (key: QueryKey) => persistedRoots.has(key[0]) && key[1] !== "lookalike" && key[1] !== "quote";

/** Seeds a detail with the list's copy of the item, as old as the list, so it opens instantly and revalidates by its own staleTime. */
const fromList = <T>(qc: QueryClient, listKey: QueryKey, find: () => T | undefined) => ({
  initialData: find,
  initialDataUpdatedAt: () => qc.getQueryState(listKey)?.dataUpdatedAt,
});

export const meQueries = {
  detail: () => queryOptions({ queryKey: queryKeys.me.all, queryFn: () => api.getMe(), staleTime: 5 * MINUTE }),
};

export const walletQueries = {
  overview: () => queryOptions({ queryKey: queryKeys.wallet.overview(), queryFn: () => api.getWallet(), staleTime: 2 * MINUTE }),
};

export const activityQueries = {
  /** Newest first, a page at a time (`nextCursor` null = the end). */
  list: () =>
    infiniteQueryOptions({
      queryKey: queryKeys.activity.list(),
      queryFn: ({ pageParam }) => api.listActivity(pageParam),
      initialPageParam: undefined as string | undefined,
      getNextPageParam: (page) => page.nextCursor ?? undefined,
      staleTime: MINUTE,
    }),
  detail: (qc: QueryClient, id: string) => {
    const listKey = activityQueries.list().queryKey;
    return queryOptions({
      queryKey: queryKeys.activity.detail(id),
      queryFn: () => api.getActivity(id),
      staleTime: 5 * MINUTE,
      ...fromList(qc, listKey, () => qc.getQueryData(listKey)?.pages.flatMap((page) => page.items).find((item) => item.id === id)),
    });
  },
};

export const contactQueries = {
  list: () => queryOptions({ queryKey: queryKeys.contacts.list(), queryFn: () => api.listContacts(), staleTime: 10 * MINUTE }),
  lookalike: (address: string) => queryOptions({ queryKey: queryKeys.contacts.lookalike(address), queryFn: () => api.checkLookalike(address), staleTime: MINUTE }),
};

export const approvalQueries = {
  /** The pending list (Home, tab badge) polls while Realtime (`user:<id>`, see useUserApprovalsLive) is off. */
  list: (status?: ApprovalStatus) =>
    queryOptions({
      queryKey: queryKeys.approvals.list(status),
      queryFn: () => api.listApprovals(status),
      staleTime: 5 * SECOND,
      refetchInterval: status === "pending" && !liveUpdates() ? 10 * SECOND : false,
    }),
  /**
   * Starts from the pending list's copy; polls while pending, and while approved (signed, executing on-chain) until it
   * lands — the fallback for Realtime on `approval:<id>` (useApprovalLive).
   */
  detail: (qc: QueryClient, id: string) => {
    const listKey = approvalQueries.list("pending").queryKey;
    return queryOptions({
      queryKey: queryKeys.approvals.detail(id),
      queryFn: () => api.getApproval(id),
      staleTime: 5 * SECOND,
      refetchInterval: (q) => (q.state.data?.status === "pending" || q.state.data?.status === "approved" ? 3 * SECOND : false),
      ...fromList(qc, listKey, () => qc.getQueryData(listKey)?.find((approval) => approval.id === id)),
    });
  },
};

export const allowanceQueries = {
  current: () => queryOptions({ queryKey: queryKeys.allowance.current(), queryFn: () => api.getAllowance(), staleTime: 2 * MINUTE }),
};

export const ruleQueries = {
  list: () => queryOptions({ queryKey: queryKeys.rules.list(), queryFn: () => api.listRules(), staleTime: 10 * MINUTE }),
  runs: () => queryOptions({ queryKey: queryKeys.rules.runs(), queryFn: () => api.listRuleRuns(), staleTime: 5 * MINUTE }),
};

export const pairingQueries = {
  /**
   * Phone side, before Face ID; carries the passkey options the tap uses. `expired` (410) = used up, timed out or
   * unknown: final (4xx are never retried). Refreshed every 4 minutes because the options' challenge lasts 5.
   */
  claim: (code: string) =>
    queryOptions({
      queryKey: queryKeys.pairing.detail(code),
      queryFn: () => api.getPairingClaim(code),
      staleTime: 4 * MINUTE,
      refetchInterval: (q) => (q.state.status === "error" ? false : 4 * MINUTE),
      refetchOnWindowFocus: false,
    }),
  /** After the claim: polls while the extension hasn't decided. */
  status: (claimToken: string) =>
    queryOptions({
      queryKey: queryKeys.pairing.status(claimToken),
      queryFn: () => api.getPairingClaimStatus(claimToken),
      refetchInterval: (q) => {
        const status = q.state.data?.status;
        return q.state.status !== "error" && (!status || status === "pending" || status === "claimed") ? 1500 : false;
      },
    }),
};

export const joinQueries = {
  /** New device, before the "Link this device" tap. Refreshed every 4 minutes because the challenge lasts 5. */
  options: () =>
    queryOptions({
      queryKey: queryKeys.join.options(),
      queryFn: () => api.joinPasskeyOptions(),
      gcTime: 0,
      staleTime: 4 * MINUTE,
      refetchInterval: 4 * MINUTE,
      refetchOnWindowFocus: false,
    }),
  /** The new device's poll, while no owner has decided. */
  status: (joinToken: string) =>
    queryOptions({
      queryKey: queryKeys.join.status(joinToken),
      queryFn: () => api.getJoinStatus(joinToken),
      refetchInterval: (q) => {
        const status = q.state.data?.status;
        return q.state.status !== "error" && (!status || status === "pending" || status === "claimed") ? 1500 : false;
      },
    }),
  /** The owner's review; follows the request until it settles. */
  detail: (code: string) =>
    queryOptions({
      queryKey: queryKeys.join.detail(code),
      queryFn: () => api.getJoin(code),
      refetchInterval: (q) => (q.state.status !== "error" && q.state.data?.status === "claimed" ? 3 * SECOND : false),
    }),
};

export const chatQueries = {
  /** Ask Lune's conversation as last shown. Never fetched: useAgentChat writes it from `open()` and the live events. */
  timeline: () => queryOptions<Timeline>({ queryKey: queryKeys.chat.timeline(), queryFn: skipToken }),
};

export const swapQueries = {
  tokens: () => queryOptions({ queryKey: queryKeys.swap.tokens(), queryFn: () => api.listSwapTokens(), staleTime: 30 * SECOND }),
  /**
   * A quote is good until `expiresAt`: it re-prices itself ~2s before (and on coming back to the app), so the one on
   * screen can always be signed. A hiccup is retried; a pair with no route is final. null = nothing to price yet.
   */
  quote: (request: SwapQuoteRequest | null) =>
    queryOptions({
      queryKey: queryKeys.swap.quote(request),
      queryFn: request ? () => api.quoteSwap(request) : skipToken,
      staleTime: (q) => (q.state.data ? Math.max(0, Date.parse(q.state.data.expiresAt) - Date.now() - 2 * SECOND) : 0),
      retry: (failures, error) => failures < 3 && isRetryable(error),
      // After the retries gave up, keep trying calmly (the old numbers stay on screen) instead of every second.
      refetchInterval: (q) =>
        q.state.status === "error" ? (isRetryable(q.state.error) ? 10 * SECOND : false) : q.state.data ? Math.max(SECOND, Date.parse(q.state.data.expiresAt) - Date.now() - 2 * SECOND) : false,
      refetchOnWindowFocus: true,
    }),
};

/** How long a range's chart is fresh: about one candle (1-minute candles for the hour, 15 for the day, then hours). */
const HISTORY_FRESH: Record<HistoryRange, number> = { "1h": MINUTE, "1d": 2 * MINUTE, "1w": 10 * MINUTE, "1m": 30 * MINUTE };

export const marketQueries = {
  /** The short ranges keep moving while they're on screen; the long ones only refresh when they go stale. */
  history: (mint: string, range: HistoryRange) =>
    queryOptions({
      queryKey: queryKeys.market.history(mint, range),
      queryFn: () => api.getTokenHistory(mint, range),
      staleTime: HISTORY_FRESH[range],
      refetchInterval: range === "1h" || range === "1d" ? HISTORY_FRESH[range] : false,
      retry: (failures, error) => failures < 2 && isRetryable(error),
    }),
};
