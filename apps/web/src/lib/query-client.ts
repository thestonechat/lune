/**
 * The app's one QueryClient and its localStorage persistence: a reopened PWA starts with the data of the last launch
 * already in the cache, so its first frame is the real screen, and revalidates it behind that (see Providers).
 * Per-domain freshness lives in lib/queries.ts.
 */
import { createSyncStoragePersister } from "@tanstack/query-sync-storage-persister";
import { hydrate, QueryClient } from "@tanstack/react-query";
import { persistQueryClientSubscribe, removeOldestQuery } from "@tanstack/react-query-persist-client";
import { ApiError } from "./api/client";
import { isPersisted } from "./queries";
import { sessionId } from "./session";
import { dataSource } from "./source";

const CACHE_KEY = "lune.cache";
/** Bump when a persisted response shape changes. */
const CACHE_VERSION = 1;
/** How long a saved cache may start a launch. It is only the first frame: everything in it is asked again at once. */
const MAX_AGE = 7 * 24 * 60 * 60 * 1000;

/** 4xx answers are final; a network error or a 5xx (`internal`) gets one more try. */
const retry = (failures: number, error: unknown) => failures < 1 && (!(error instanceof ApiError) || error.code === "internal");

const storage = () => {
  try {
    return typeof window === "undefined" ? undefined : window.localStorage;
  } catch {
    return undefined;
  }
};

/**
 * Who the cached data belongs to. Each save is stamped with the owner at the moment it is taken (sign-in and
 * sign-out happen without a reload) and a launch only accepts a cache saved under its own, so mock data never shows
 * in real mode and one user's data never shows for another.
 */
const owner = () => `v${CACHE_VERSION}:${dataSource()}:${sessionId() ?? "signed-out"}`;

const persister = createSyncStoragePersister({ storage: storage(), key: CACHE_KEY, retry: removeOldestQuery });

/**
 * A client that starts out holding what the last launch saved. Read synchronously, so the first render already has
 * it; marked stale, so every screen asks for it again as it mounts.
 */
export function makeQueryClient() {
  // gcTime ≥ the saved cache's max age, so what was restored isn't dropped before a screen asks for it.
  const client = new QueryClient({ defaultOptions: { queries: { retry, gcTime: MAX_AGE } } });
  try {
    const saved = persister.restoreClient();
    // localStorage answers at once, never with a promise.
    if (saved && !("then" in saved) && saved.buster === owner() && Date.now() - saved.timestamp < MAX_AGE) {
      // The last known data, whatever became of the last attempt to refresh it, and due for another.
      const queries = saved.clientState.queries.map((query) => ({ ...query, state: { ...query.state, status: "success" as const, error: null, isInvalidated: true } }));
      hydrate(client, { ...saved.clientState, queries });
    }
  } catch {
    // Unreadable: start empty, the next save replaces it.
  }
  return client;
}

/** Saves the cache as it changes; returns the unsubscribe. */
export const persistCache = (client: QueryClient) =>
  persistQueryClientSubscribe({
    queryClient: client,
    persister: { ...persister, persistClient: (saved) => persister.persistClient({ ...saved, buster: owner() }) },
    dehydrateOptions: {
      // Anything with data, also when its last refresh failed: a launch without network must not empty the saved cache.
      shouldDehydrateQuery: (query) => query.state.data !== undefined && isPersisted(query.queryKey),
      // Mutations carry passkey signatures: never saved.
      shouldDehydrateMutation: () => false,
    },
  });

/** Sign-out and source switches: nothing saved survives them. */
export function clearPersistedCache() {
  try {
    storage()?.removeItem(CACHE_KEY);
  } catch {
    // storage unavailable — nothing was saved either
  }
}
