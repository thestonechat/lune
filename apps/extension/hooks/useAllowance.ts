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
    mutationFn: ({ periodLimit, proof }: { periodLimit: string; proof: OwnerProof }) => send({ type: 'allowance.update', periodLimit, proof }),
    onSuccess: () => {
      void client.invalidateQueries({ queryKey: allowanceKeys.all });
      void client.invalidateQueries({ queryKey: approvalKeys.all });
    },
  });
}
