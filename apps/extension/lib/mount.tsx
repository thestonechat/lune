import { QueryClient } from '@tanstack/react-query';
import { StrictMode, type ReactNode } from 'react';
import { createRoot } from 'react-dom/client';
import { Providers } from '@/components/Providers';
import { loadFonts } from '@/lib/fonts';
import { persistCache, restoreCache } from '@/lib/query-cache';
import '@/assets/page.css';

/**
 * One client per page. Cached data is shown at once and revalidated when older than `staleTime`; live updates come
 * from useLiveData (polling until Realtime), so focus refetches would only duplicate them.
 */
function createQueryClient(): QueryClient {
  return new QueryClient({
    defaultOptions: {
      queries: { staleTime: 30_000, gcTime: 30 * 60_000, retry: 1, refetchOnWindowFocus: false },
      mutations: { retry: 0 },
    },
  });
}

/** Shared bootstrap for extension pages (popup, side panel, unlock frame): hydrate the warm cache, then render. */
export async function mountPage(app: ReactNode): Promise<void> {
  loadFonts();
  const client = createQueryClient();
  await restoreCache(client);
  persistCache(client);
  createRoot(document.getElementById('root')!).render(
    <StrictMode>
      <Providers client={client}>{app}</Providers>
    </StrictMode>,
  );
}
