import { QueryClientProvider, type QueryClient } from '@tanstack/react-query';
import { MotionConfig } from 'motion/react';
import type { ReactNode } from 'react';
import { useLiveData } from '@/hooks/useLiveData';
import { useTheme } from '@/hooks/useTheme';

function Live({ children }: { children: ReactNode }) {
  useLiveData();
  useTheme();
  return children;
}

/** Root for every extension page: React Query, motion (reduced-motion aware), theme and live sync. */
export function Providers({ client, children }: { client: QueryClient; children: ReactNode }) {
  return (
    <QueryClientProvider client={client}>
      <MotionConfig reducedMotion="user">
        <Live>{children}</Live>
      </MotionConfig>
    </QueryClientProvider>
  );
}
