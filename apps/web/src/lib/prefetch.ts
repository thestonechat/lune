/**
 * Prefetching. Data: the signed-in essentials on app start, and a route's data on the intent to open it
 * (PrefetchLink); these respect each query's staleTime, so repeating one is free while the data is fresh.
 * Screens: every route's shell on app start, so no navigation waits on the server.
 */
import type { QueryClient } from "@tanstack/react-query";
import { activityQueries, allowanceQueries, approvalQueries, contactQueries, marketQueries, meQueries, ruleQueries, walletQueries } from "./queries";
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
  // A token opens on its day chart.
  [/^\/token\/([^/]+)$/, (qc, mint) => Promise.all([qc.prefetchQuery(walletQueries.overview()), qc.prefetchQuery(marketQueries.history(mint, "1d"))])],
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

/** Every screen a tap or a redirect opens. Detail routes ([id]) are fetched by the links to them, as those appear. */
const SCREENS = ["/", "/activity", "/ask", "/ask/allowance", "/ask/automations", "/contacts", "/contacts/new", "/settings", "/send", "/swap", "/receive", "/link", "/welcome"];

/** App start: the shell of each screen. Kept for the whole visit (next.config.ts) and across launches (app/sw.js/route.ts). */
export const prefetchScreens = (router: { prefetch: (href: string) => void }) => SCREENS.forEach((href) => router.prefetch(href));

/** App start, signed in: everything Home and the tabs show first. */
export function prefetchStartup(qc: QueryClient) {
  if (!sessionToken()) return;
  void qc.prefetchQuery(meQueries.detail());
  void home(qc, "");
  void contacts(qc, "");
}
