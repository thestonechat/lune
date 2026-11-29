import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { api } from '@/lib/api/client';
import { send } from '@/lib/messaging';
import { allowanceKeys, approvalKeys, queries } from '@/lib/queries';
import type { OwnerProof } from '@/lib/vault/vault';

export function useAllowance() {
  return useQuery(queries.allowance(api));
}

/** The wallet's main token (the one the AI allowance counts in): swaps into it read as sales. */
export const useBaseMint = () => useQuery({ ...queries.allowance(api), select: (a) => a?.token.mint ?? null }).data;

/** Owner-signed allowance change (password / Touch ID re-checked in the background: raising it is high-risk). */
export function useUpdateAllowance() {
  const client = useQueryClient();
  return useMutation({
    mutationFn: async ({ periodLimit, proof }: { periodLimit: string; proof: OwnerProof }) => {
      const approval = await send({ type: 'allowance.update', periodLimit, proof });
      // Signed but not applied on-chain: the old limit still stands.
      if (approval.status !== 'executed') throw new Error(approval.error ?? "Couldn't change the limit. Try again.");
      return approval;
    },
    onSettled: () => {
      void client.invalidateQueries({ queryKey: allowanceKeys.all });
      void client.invalidateQueries({ queryKey: approvalKeys.all });
    },
  });
}
