/**
 * The app's one QueryClient and its localStorage persistence: a reopened PWA paints the last data at once and
 * revalidates it (see Providers). Per-domain freshness lives in lib/queries.ts.
 */
import { createSyncStoragePersister } from "@tanstack/query-sync-storage-persister";
import { defaultShouldDehydrateQuery, QueryClient } from "@tanstack/react-query";
import { removeOldestQuery, type PersistQueryClientOptions } from "@tanstack/react-query-persist-client";
import { ApiError } from "./api/client";
import { isPersisted } from "./queries";
import { sessionId } from "./session";
import { dataSource } from "./source";

const CACHE_KEY = "lune.cache";
/** Bump when a persisted response shape changes. */
const CACHE_VERSION = 1;
const DAY = 24 * 60 * 60 * 1000;

/** 4xx answers are final; a network error or a 5xx (`internal`) gets one more try. */
const retry = (failures: number, error: unknown) => failures < 1 && (!(error instanceof ApiError) || error.code === "internal");

export const makeQueryClient = () =>
  new QueryClient({
    // gcTime ≥ the persisted maxAge, so what was restored isn't dropped before a screen asks for it.
    defaultOptions: { queries: { retry, gcTime: DAY } },
  });

const storage = () => {
  try {
    return typeof window === "undefined" ? undefined : window.localStorage;
  } catch {
    return undefined;
  }
};

/** Who the cached data belongs to. Restoring only accepts a cache saved under the current one. */
const owner = () => `v${CACHE_VERSION}:${dataSource()}:${sessionId() ?? "signed-out"}`;

/**
 * Route segments hydrate after the root (their chunks load async), and a segment that finds data the server didn't
 * render fails hydration. So restored data enters the cache only once the page's scripts ran and the hydration work
 * they queued had its turn.
 */
const hydrationSettled = () =>
  new Promise<void>((resolve) => {
    const settle = () => (window.requestIdleCallback ?? ((fn) => window.setTimeout(fn, 50)))(() => resolve(), { timeout: 300 });
    if (document.readyState === "complete") settle();
    else window.addEventListener("load", settle, { once: true });
  });

/**
 * Each save is stamped with the owner at the moment it is taken (sign-in and sign-out happen without a reload), so
 * mock data never shows in real mode and one user's data never shows for another.
 */
export function persistOptions(): Omit<PersistQueryClientOptions, "queryClient"> {
  const persister = createSyncStoragePersister({ storage: storage(), key: CACHE_KEY, retry: removeOldestQuery });
  return {
    persister: {
      ...persister,
      persistClient: (client) => persister.persistClient({ ...client, buster: owner() }),
      // Waits only when there is a cache to restore; otherwise the first fetches start at once.
      restoreClient: async () => {
        const saved = await persister.restoreClient();
        if (saved?.buster === owner()) await hydrationSettled();
        return saved;
      },
    },
    buster: owner(),
    maxAge: DAY,
    dehydrateOptions: {
      shouldDehydrateQuery: (query) => defaultShouldDehydrateQuery(query) && isPersisted(query.queryKey),
      // Mutations carry passkey signatures: never saved.
      shouldDehydrateMutation: () => false,
    },
  };
}

/** Sign-out and source switches: nothing saved survives them. */
export function clearPersistedCache() {
  try {
    storage()?.removeItem(CACHE_KEY);
  } catch {
    // storage unavailable — nothing was saved either
  }
}
