import type { PairingCreated, PairingStatus } from '@lune/core/contracts';
import { useMutation, useQuery } from '@tanstack/react-query';
import { useEffect, useRef } from 'react';
import { api } from '@/lib/api/client';
import { queries } from '@/lib/queries';

const POLL_MS = 1500;
const WAITING: ReadonlySet<PairingStatus> = new Set(['pending', 'claimed']);

/**
 * "Add to phone": creates a one-time pairing code (unless `initial` is given) and polls it until the phone claims it
 * and the owner signs, or it expires. `renew()` swaps in a fresh code.
 */
export function usePairing(initial?: PairingCreated) {
  const { mutate, data: fresh, isPending: creating, error: createError } = useMutation({ mutationFn: () => api.createPairing() });

  // Ref guard: StrictMode re-runs effects, and a second code would replace the first one server-side.
  const requested = useRef(false);
  useEffect(() => {
    if (initial || requested.current) return;
    requested.current = true;
    mutate();
  }, [initial, mutate]);

  const created = fresh ?? initial ?? null;
  const query = useQuery({
    ...queries.pairing(api, created?.id ?? ''),
    enabled: !!created,
    refetchInterval: (q) => (q.state.data && !WAITING.has(q.state.data.status) ? false : POLL_MS),
  });

  return {
    created,
    pairing: query.data ?? null,
    /** Until the first poll lands, a just-created code is pending. */
    status: query.data?.status ?? 'pending',
    creating,
    error: createError ?? query.error,
    renew: () => mutate(),
  };
}
