/**
 * Warm query cache shared by the background and every extension page. The background prefetches into it, pages
 * hydrate from it before their first render and write back what they fetch — so the popup opens on data and
 * revalidates behind it.
 *
 * It lives in the extension's own IndexedDB: it survives a browser restart, and only the background and extension
 * pages can open it. (storage.local would be read by the content script of every tab, and would hand each write to
 * all of them through storage.onChanged.) It is cleared when the wallet in this browser changes (`clearCache`).
 */
import type { QueryClient, QueryKey } from '@tanstack/react-query';
import { browser } from 'wxt/browser';
import { currentBackend } from '@/lib/api/backend';
import type { VaultStatus } from '@/lib/vault/vault';
import { vaultKeys } from './queries';

const DATABASE = 'lune';
const STORE = 'cache';
const CACHE_KEY = 'lune:query-cache';
/** Separate key, written only by the background: pages merging server data can never overwrite a lock. */
const VAULT_KEY = 'lune:vault-status';
const VERSION = 1;
/**
 * Server data worth carrying between pages (pairing codes and one-off checks are not). The lock state is cached
 * separately (see `cacheVaultStatus`).
 */
const PAGE_ROOTS: ReadonlySet<unknown> = new Set(['wallet', 'allowance', 'activity', 'contacts', 'approvals', 'rules', 'market']);
const WRITE_DELAY_MS = 250;

export interface CacheEntry {
  key: QueryKey;
  data: unknown;
  updatedAt: number;
}

interface Snapshot {
  version: typeof VERSION;
  backend: string;
  entries: CacheEntry[];
}

const hash = (key: QueryKey) => JSON.stringify(key);

const settled = <T>(request: IDBRequest<T>) =>
  new Promise<T>((resolve, reject) => {
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });

let database: Promise<IDBDatabase> | undefined;

/** One request on the cache's object store (the database is opened once per context). */
async function onStore<T>(mode: IDBTransactionMode, run: (store: IDBObjectStore) => IDBRequest<T>): Promise<T> {
  if (!database) {
    const open = indexedDB.open(DATABASE, 1);
    open.onupgradeneeded = () => open.result.createObjectStore(STORE);
    database = settled(open);
  }
  const db = await database;
  return settled(run(db.transaction(STORE, mode).objectStore(STORE)));
}

async function read(): Promise<CacheEntry[]> {
  const snapshot = (await onStore('readonly', (store) => store.get(CACHE_KEY))) as Snapshot | undefined;
  if (snapshot?.version !== VERSION || snapshot.backend !== (await currentBackend())) return [];
  return snapshot.entries;
}

async function write(entries: CacheEntry[]): Promise<void> {
  const snapshot: Snapshot = { version: VERSION, backend: await currentBackend(), entries };
  await onStore('readwrite', (store) => store.put(snapshot, CACHE_KEY));
}

/**
 * Merge fresh entries into what is stored. The background and every open page write here, so of two copies of a key
 * the newer one stays: a page that sat open on old data never overwrites what was fetched after it.
 */
export async function mergeCache(fresh: CacheEntry[]): Promise<void> {
  const byKey = new Map((await read()).map((entry) => [hash(entry.key), entry]));
  for (const entry of fresh) {
    const key = hash(entry.key);
    const stored = byKey.get(key);
    if (!stored || stored.updatedAt <= entry.updatedAt) byKey.set(key, entry);
  }
  await write([...byKey.values()]);
}

/** A new key or a removed wallet: nothing cached belongs to it. */
export async function clearCache(): Promise<void> {
  await onStore('readwrite', (store) => store.delete(CACHE_KEY));
}

/** Background only: the lock state, published on every change. Kept in storage.session: it must not outlive the browser session. */
export function cacheVaultStatus(status: VaultStatus): Promise<void> {
  return browser.storage.session.set({ [VAULT_KEY]: status });
}

/** A lock state whose deadline has passed is no longer true — the page asks the background instead. */
async function readVaultStatus(): Promise<VaultStatus | null> {
  const status = (await browser.storage.session.get(VAULT_KEY))[VAULT_KEY] as VaultStatus | undefined;
  if (!status || (status.unlocked && (status.expiresAt === null || status.expiresAt <= Date.now()))) return null;
  return status;
}

/** Pages: hydrate before the first render, so cached screens never flash a skeleton. */
export async function restoreCache(client: QueryClient): Promise<void> {
  try {
    const [entries, status] = await Promise.all([read(), readVaultStatus()]);
    for (const entry of entries) if (entry.data != null) client.setQueryData(entry.key, entry.data, { updatedAt: entry.updatedAt });
    if (status) client.setQueryData(vaultKeys.status, status);
  } catch {
    // An empty cache only costs a loading state.
  }
}

/** Pages: write successful queries back (debounced). Returns an unsubscribe. */
export function persistCache(client: QueryClient): () => void {
  let timer: ReturnType<typeof setTimeout> | undefined;
  const flush = () => {
    const entries = client
      .getQueryCache()
      .getAll()
      // null = signed out / not set up yet: always decided live, never from the cache.
      .filter((q) => q.state.status === 'success' && q.state.data != null && PAGE_ROOTS.has(q.queryKey[0]))
      .map((q) => ({ key: q.queryKey, data: q.state.data, updatedAt: q.state.dataUpdatedAt }));
    mergeCache(entries).catch(() => {});
  };
  const unsubscribe = client.getQueryCache().subscribe((event) => {
    if (event.type !== 'updated' || event.action.type !== 'success' || !PAGE_ROOTS.has(event.query.queryKey[0])) return;
    clearTimeout(timer);
    timer = setTimeout(flush, WRITE_DELAY_MS);
  });
  return () => {
    clearTimeout(timer);
    unsubscribe();
  };
}
