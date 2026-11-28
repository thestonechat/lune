/**
 * Warm query cache shared by every extension context, in storage.session (extension pages + background only; cleared
 * when the browser closes). The background prefetches into it, pages hydrate from it before their first render and
 * write back what they fetch — so the popup opens on data and revalidates behind it.
 */
import type { QueryClient, QueryKey } from '@tanstack/react-query';
import { browser } from 'wxt/browser';
import { currentBackend } from '@/lib/api/backend';
import type { VaultStatus } from '@/lib/vault/vault';
import { vaultKeys } from './queries';

const CACHE_KEY = 'lune:query-cache';
/** Separate key, written only by the background: pages merging server data can never overwrite a lock. */
const VAULT_KEY = 'lune:vault-status';
const VERSION = 1;
/**
 * Server data worth carrying between pages (pairing codes and one-off checks are not). The lock state is cached
 * separately (see `cacheVaultStatus`).
 */
const PAGE_ROOTS: ReadonlySet<unknown> = new Set(['wallet', 'allowance', 'activity', 'contacts', 'approvals', 'rules']);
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

async function read(): Promise<CacheEntry[]> {
  const snapshot = (await browser.storage.session.get(CACHE_KEY))[CACHE_KEY] as Snapshot | undefined;
  if (snapshot?.version !== VERSION || snapshot.backend !== (await currentBackend())) return [];
  return snapshot.entries;
}

async function write(entries: CacheEntry[]): Promise<void> {
  const snapshot: Snapshot = { version: VERSION, backend: await currentBackend(), entries };
  await browser.storage.session.set({ [CACHE_KEY]: snapshot });
}

/** Merge fresh entries over what is stored (the background and every open page write here). */
export async function mergeCache(fresh: CacheEntry[]): Promise<void> {
  const byKey = new Map((await read()).map((entry) => [hash(entry.key), entry]));
  for (const entry of fresh) byKey.set(hash(entry.key), entry);
  await write([...byKey.values()]);
}

/** A new key or a removed wallet: nothing cached belongs to it. */
export function clearCache(): Promise<void> {
  return browser.storage.session.remove(CACHE_KEY);
}

/** Background only: the lock state, published on every change. */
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
