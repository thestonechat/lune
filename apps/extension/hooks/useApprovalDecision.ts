import type { Approval, ApprovalStatus } from '@lune/core/contracts';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { useCallback } from 'react';
import { api } from '@/lib/api/client';
import { send } from '@/lib/messaging';
import { approvalKeys, serverDomains } from '@/lib/queries';
import type { OwnerProof } from '@/lib/vault/vault';

type Snapshot = [readonly unknown[], unknown][];

/**
 * Approve (password / Touch ID + owner signature in the background) or reject one approval. The decision shows at once in every
 * cached approvals list and the detail view, rolls back if the background refuses, then everything it touches refetches.
 */
export function useDecideApproval(approvalId: string) {
  const client = useQueryClient();

  const decide = async (status: ApprovalStatus): Promise<Snapshot> => {
    await client.cancelQueries({ queryKey: approvalKeys.all });
    const previous = client.getQueriesData({ queryKey: approvalKeys.all });
    const mark = (approval: Approval) => (approval.id === approvalId ? { ...approval, status } : approval);
    client.setQueriesData<Approval[]>({ queryKey: [...approvalKeys.all, 'list'] }, (list) => list?.map(mark));
    client.setQueryData<Approval>(approvalKeys.detail(approvalId), (approval) => approval && mark(approval));
    return previous;
  };
  const rollback = (_error: Error, _input: unknown, previous: Snapshot | undefined) => {
    for (const [key, data] of previous ?? []) client.setQueryData(key, data);
  };
  const onSuccess = (approval: Approval) => client.setQueryData(approvalKeys.detail(approvalId), approval);
  const onSettled = () => Promise.all(serverDomains.map((key) => client.invalidateQueries({ queryKey: key })));

  const approve = useMutation({
    mutationFn: (proof: OwnerProof) => send({ type: 'approval.approve', approvalId, proof }),
    onMutate: () => decide('approved'),
    onError: rollback,
    onSuccess,
    onSettled,
  });
  const reject = useMutation({
    mutationFn: () => send({ type: 'approval.reject', approvalId }),
    onMutate: () => decide('rejected'),
    onError: rollback,
    onSuccess,
    onSettled,
  });
  return { approve, reject };
}

/** A review closed without signing: withdraw its approval so it doesn't wait on Home ("Needs your OK"). */
export function useWithdrawApproval() {
  const client = useQueryClient();
  return useCallback(
    (approvalId: string) =>
      void api
        .rejectApproval(approvalId)
        .catch(() => undefined)
        .then(() => client.invalidateQueries({ queryKey: approvalKeys.all })),
    [client],
  );
}
