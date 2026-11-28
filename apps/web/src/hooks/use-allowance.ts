"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { parseUnits } from "@lune/core/contracts";
import { api } from "@/lib/api/client";
import { allowanceQueries, queryKeys } from "@/lib/queries";

export const useAllowance = () => useQuery(allowanceQueries.current());

/** The wallet's main token (the one the AI allowance counts in): swaps into it read as sales. */
export const useBaseMint = () => useQuery({ ...allowanceQueries.current(), select: (a) => a?.token.mint ?? null }).data;

/** Changing the on-chain limit, step 1 of 2: opens the `update_allowance` approval. Step 2 is the owner's Face ID on it. */
export function useUpdateAllowance() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (perDay: number) => api.requestAllowanceUpdate({ periodLimit: parseUnits(String(perDay), 6).toString() }),
    onSuccess: () => void qc.invalidateQueries({ queryKey: queryKeys.approvals.all }),
  });
}
