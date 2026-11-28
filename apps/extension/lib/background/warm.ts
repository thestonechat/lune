/** Background prefetch: keeps the shared query cache warm so the popup opens on data (see lib/query-cache.ts). */
import type { Approval } from '@lune/core/contracts';
import type { QueryKey } from '@tanstack/react-query';
import { readToken } from '@/lib/api/auth';
import { api } from '@/lib/api/client';
import { cacheVaultStatus, mergeCache, type CacheEntry } from '@/lib/query-cache';
import { queries } from '@/lib/queries';
import * as vault from '@/lib/vault/vault';

interface Prefetch {
  queryKey: QueryKey;
  queryFn: () => Promise<unknown>;
}

/** Fetches what the popup's first screens show. Returns the approvals it saw (for the badge), or null if it couldn't. */
export async function warmCache(): Promise<Approval[] | null> {
  // The lock state goes first, so a popup opened right after a lock never shows the wallet.
  const status = await vault.status();
  await cacheVaultStatus(status);
  // Signed out and locked: nothing to fetch until the owner unlocks.
  if (!status.exists || (!status.unlocked && !(await readToken()))) return null;

  const approvals = queries.approvals(api);
  const prefetches: Prefetch[] = [queries.wallet(api), queries.allowance(api), queries.activity(api), queries.contacts(api), approvals];
  const results = await Promise.allSettled(prefetches.map((p) => p.queryFn()));
  const entries: CacheEntry[] = [];
  results.forEach((result, i) => {
    // null = signed out or not set up yet; a page decides that from a live answer, never from the cache.
    if (result.status === 'fulfilled' && result.value !== null) entries.push({ key: prefetches[i]!.queryKey, data: result.value, updatedAt: Date.now() });
  });
  await mergeCache(entries);
  const last = results.at(-1);
  return last?.status === 'fulfilled' ? (last.value as Approval[]) : null;
}
