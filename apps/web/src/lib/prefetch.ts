/**
 * Data prefetching: the signed-in essentials on app start, and a route's data on the intent to open it (PrefetchLink).
 * Prefetches respect each query's staleTime, so repeating one is free while the data is fresh.
 */
import type { QueryClient } from "@tanstack/react-query";
import { activityQueries, allowanceQueries, approvalQueries, contactQueries, meQueries, ruleQueries, walletQueries } from "./queries";
import { sessionToken } from "./session";

type Prefetch = (qc: QueryClient, param: string) => unknown;

const home: Prefetch = (qc) =>
  Promise.all([
    qc.prefetchQuery(walletQueries.overview()),
    qc.prefetchQuery(approvalQueries.list("pending")),
    qc.prefetchQuery(allowanceQueries.current()),
    qc.prefetchInfiniteQuery(activityQueries.list()),
  ]);
const contacts: Prefetch = (qc) => qc.prefetchQuery(contactQueries.list());

/** Pathname patterns → what their screen reads first. */
const routes: [RegExp, Prefetch][] = [
  [/^\/$/, home],
  [/^\/activity$/, (qc) => qc.prefetchInfiniteQuery(activityQueries.list())],
  [/^\/activity\/([^/]+)$/, (qc, id) => qc.prefetchQuery(activityQueries.detail(qc, id))],
  [/^\/contacts(?:\/[^/]+)?$/, contacts],
  [/^\/approve\/([^/]+)$/, (qc, id) => qc.prefetchQuery(approvalQueries.detail(qc, id))],
  [/^\/settings$/, (qc) => qc.prefetchQuery(meQueries.detail())],
  // Ask Lune's header menu shows the daily limit and the running rules.
  [/^\/ask$/, (qc) => Promise.all([qc.prefetchQuery(allowanceQueries.current()), qc.prefetchQuery(ruleQueries.list())])],
  [/^\/ask\/allowance$/, (qc) => qc.prefetchQuery(allowanceQueries.current())],
  [/^\/ask\/automations$/, (qc) => Promise.all([qc.prefetchQuery(ruleQueries.list()), qc.prefetchQuery(ruleQueries.runs())])],
];

/** Warms the data of the screen `href` opens (internal links only; anything unknown is a no-op). */
export function prefetchRoute(qc: QueryClient, href: string) {
  const path = href.split(/[?#]/)[0];
  for (const [pattern, prefetch] of routes) {
    const match = pattern.exec(path);
    if (match) return void prefetch(qc, decodeURIComponent(match[1] ?? ""));
  }
}

/** App start, signed in: everything Home and the tabs show first. */
export function prefetchStartup(qc: QueryClient) {
  if (!sessionToken()) return;
  void qc.prefetchQuery(meQueries.detail());
  void home(qc, "");
  void contacts(qc, "");
}
