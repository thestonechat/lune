"use client";

import { useIsMutating, useMutation, useMutationState, useQuery, useQueryClient, type MutationState, type QueryClient } from "@tanstack/react-query";
import { useEffect } from "react";
import { api } from "@/lib/api/client";
import type { Approval, ApprovalStatus, OwnerSignature } from "@lune/core/contracts";
import { currentPasskeySigner, signWithPasskey } from "@/lib/passkey";
import { approvalQueries, queryKeys } from "@/lib/queries";
import { listenApprovals, type ApprovalChange } from "@/lib/realtime";

export const usePendingApprovals = () => useQuery(approvalQueries.list("pending"));

/** Everything an approval can touch. */
const touched = [
  queryKeys.approvals.all,
  queryKeys.wallet.all,
  queryKeys.activity.all,
  queryKeys.rules.all,
  queryKeys.allowance.all,
  queryKeys.contacts.all,
  // Signers (add_signer) live on `me`; a swap changes the balances its picker shows.
  queryKeys.me.all,
  queryKeys.swap.all,
];

/** A new request only changes the approvals; a decided one may have changed anything it touches. */
const refresh = (qc: QueryClient) => (change: ApprovalChange) => {
  for (const queryKey of change.status === "pending" ? [queryKeys.approvals.all] : touched) void qc.invalidateQueries({ queryKey });
};

/** Realtime for one approval (`approval:<id>`); its query also polls while pending. */
export function useApprovalLive(id: string) {
  const qc = useQueryClient();
  useEffect(() => listenApprovals(`approval:${id}`, "status", refresh(qc)), [qc, id]);
}

/** Realtime for every approval of the signed-in user (`user:<userId>`): Home and the tab badge. Mount once. */
export function useUserApprovalsLive(userId: string | undefined) {
  const qc = useQueryClient();
  useEffect(() => (userId ? listenApprovals(`user:${userId}`, "approval", refresh(qc)) : undefined), [qc, userId]);
}

/** Live status (Realtime + polling while pending), paused while a decision is in flight so a stale poll can't revert it. */
export function useApproval(id: string) {
  useApprovalLive(id);
  const qc = useQueryClient();
  const deciding = useIsMutating({ mutationKey: queryKeys.approvals.decide(id) }) > 0;
  const options = approvalQueries.detail(qc, id);
  return useQuery({ ...options, refetchInterval: deciding ? false : options.refetchInterval });
}

type Decision = "reject" | Promise<OwnerSignature>;
type Snapshot = { detail?: Approval; pending?: Approval[] };

/** Optimistic: the request leaves the pending list and shows its new status before the server confirms it. */
function showDecided(qc: QueryClient, id: string, status: ApprovalStatus) {
  qc.setQueryData(queryKeys.approvals.detail(id), (a: Approval | undefined) => a && { ...a, status, decidedAt: new Date().toISOString() });
  qc.setQueryData(approvalQueries.list("pending").queryKey, (list) => list?.filter((a) => a.id !== id));
}

/**
 * prepare → Face ID → submit, split for iOS Safari: WebAuthn only runs inside the tap's user activation, which an
 * awaited request ends. So the sign request is prepared while the screen shows (again shortly before it expires and
 * after a failed try), and `approve()` starts Face ID synchronously — call it straight from the tap. Reject needs no signature.
 * `canSign: false` (e.g. the request expired) skips preparing.
 *
 * Optimistic: a reject shows as rejected at once; an approval shows as signed once Face ID passed. Both roll back if the
 * server refuses. The state below is the latest attempt's, read from the mutation cache, so it survives the remount a
 * rollback causes (the review screen comes back with the error).
 */
export function useDecideApproval(id: string, canSign = true) {
  const qc = useQueryClient();
  const detailKey = queryKeys.approvals.detail(id);
  const pendingKey = approvalQueries.list("pending").queryKey;
  const mutationKey = queryKeys.approvals.decide(id);
  const decide = useMutation({
    mutationKey,
    mutationFn: async (decision: Decision) => {
      if (decision === "reject") return api.rejectApproval(id);
      const signature = await decision;
      showDecided(qc, id, "approved");
      return api.submitApproval(id, signature);
    },
    onMutate: async (decision): Promise<Snapshot> => {
      await Promise.all([qc.cancelQueries({ queryKey: detailKey }), qc.cancelQueries({ queryKey: pendingKey })]);
      const snapshot = { detail: qc.getQueryData<Approval>(detailKey), pending: qc.getQueryData(pendingKey) };
      if (decision === "reject") showDecided(qc, id, "rejected");
      return snapshot;
    },
    onSuccess: (approval) => {
      qc.setQueryData(detailKey, approval);
      for (const queryKey of touched) void qc.invalidateQueries({ queryKey });
    },
    onError: (_error, _decision, snapshot) => {
      qc.setQueryData(detailKey, snapshot?.detail);
      qc.setQueryData(pendingKey, snapshot?.pending);
      void qc.invalidateQueries({ queryKey: queryKeys.approvals.all });
      // The challenge may be spent: prepare a fresh one before the next try.
      void qc.invalidateQueries({ queryKey: queryKeys.ownerSign.prepare(id) });
    },
  });
  const latest = useMutationState({ filters: { mutationKey }, select: (m) => m.state as MutationState<Approval, Error, Decision, Snapshot> }).at(-1);
  const status = latest?.status ?? "idle";
  const prepared = useQuery({
    queryKey: queryKeys.ownerSign.prepare(id),
    queryFn: () => api.prepareApproval(id, currentPasskeySigner()),
    enabled: canSign && status !== "pending" && status !== "success",
    retry: false,
    gcTime: 0,
    // Good until ~30s before it expires, so one seeded by the caller (accepting a join) is used as is, then renewed.
    staleTime: (q) => (q.state.data ? Math.max(0, Date.parse(q.state.data.expiresAt) - Date.now() - 30_000) : 0),
    refetchOnWindowFocus: false,
    refetchInterval: (q) => (q.state.data ? Math.max(5_000, Date.parse(q.state.data.expiresAt) - Date.now() - 30_000) : false),
  });

  return {
    isPending: status === "pending",
    isSuccess: status === "success",
    isError: status === "error",
    variables: latest?.variables,
    approving: latest?.variables !== undefined && latest.variables !== "reject",
    approve: (options?: Parameters<typeof decide.mutate>[1]) => prepared.data && decide.mutate(signWithPasskey(prepared.data), options),
    reject: () => decide.mutate("reject"),
    /** A prepared request is ready to sign. */
    ready: !!prepared.data && !prepared.isFetching,
    error: latest?.error ?? prepared.error,
  };
}
