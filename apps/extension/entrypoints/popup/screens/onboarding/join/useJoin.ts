import type { PairingStatus } from '@lune/core/contracts';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useEffect, useRef } from 'react';
import { send, type ResponseMap } from '@/lib/messaging';
import { vaultKeys } from '@/lib/queries';
import { deviceLabel } from './deviceLabel';

export type JoinReply = ResponseMap['join.status'];
export type JoinPhase = 'starting' | 'error' | PairingStatus;

const POLL_MS = 2000;
const WAITING: ReadonlySet<PairingStatus> = new Set(['pending', 'claimed']);

/**
 * Popup reopened mid-join: asks the background once per mount. Reading a finished join also hands this browser its
 * session (and clears the join), so the answer is kept as is and never asked again.
 */
export function useResumedJoin(enabled: boolean, onFound: () => void) {
  const { mutate, data, isIdle, isPending } = useMutation({ mutationFn: () => send({ type: 'join.status' }) });
  const found = useRef(onFound);
  // Ref guard: StrictMode re-runs effects.
  const asked = useRef(false);
  useEffect(() => {
    if (!enabled || asked.current) return;
    asked.current = true;
    mutate(undefined, { onSuccess: (reply) => reply.join && found.current() });
  }, [enabled, mutate]);
  return { checking: enabled && (isIdle || isPending), reply: data?.join ? data : null };
}

/**
 * "I already have Lune" on this browser: `start(password)` makes (or unlocks) the device key and asks to join;
 * `start()` without one swaps in a fresh code. Polls until an owner device approves, declines, or the code expires.
 * `leave()` ("Not my wallet") deletes this browser's key and vault; the app then gates on the missing vault again.
 */
export function useJoin(resumed: JoinReply | null) {
  const client = useQueryClient();
  const start = useMutation({ mutationFn: (password?: string) => send({ type: 'join.start', label: deviceLabel(), password }) });
  const started = start.data ?? resumed?.join ?? null;

  const poll = useQuery({
    queryKey: ['join', 'status', started?.code],
    queryFn: () => send({ type: 'join.status' }),
    enabled: !!started && !start.isPending,
    // A resumed join starts from what the background just said (a finished one must not be read twice).
    initialData: !start.data && resumed ? resumed : undefined,
    refetchInterval: (query) => (query.state.data && !WAITING.has(query.state.data.status) ? false : POLL_MS),
  });

  const leave = useMutation({
    mutationFn: () => send({ type: 'join.leave' }),
    onSuccess: () => client.invalidateQueries({ queryKey: vaultKeys.status }),
  });

  const phase: JoinPhase = start.isError ? 'error' : start.isPending || !started ? 'starting' : (poll.data?.status ?? 'pending');

  return {
    started,
    phase,
    /** The accepting wallet's name, once an owner accepted the code. */
    walletName: poll.data?.walletName ?? null,
    /** Rejected because this browser withdrew it (e.g. from another window), not because an owner said no. */
    cancelled: poll.data?.cancelled ?? false,
    error: start.error,
    leaving: leave.isPending,
    leaveError: leave.error,
    leave: (onLeft: () => void) => leave.mutate(undefined, { onSuccess: onLeft }),
    start: (password?: string) => start.mutate(password),
    retry: () => start.mutate(start.variables),
  };
}

export type JoinState = ReturnType<typeof useJoin>;
