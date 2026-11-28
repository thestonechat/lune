import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { api } from '@/lib/api/client';
import { send } from '@/lib/messaging';
import { allowanceKeys, approvalKeys, queries } from '@/lib/queries';

export function useAllowance() {
  return useQuery(queries.allowance(api));
}

/** Owner-signed allowance change (password re-checked in the background: raising it is high-risk). */
export function useUpdateAllowance() {
  const client = useQueryClient();
  return useMutation({
    mutationFn: ({ periodLimit, password }: { periodLimit: string; password: string }) => send({ type: 'allowance.update', periodLimit, password }),
    onSuccess: () => {
      void client.invalidateQueries({ queryKey: allowanceKeys.all });
      void client.invalidateQueries({ queryKey: approvalKeys.all });
    },
  });
}
