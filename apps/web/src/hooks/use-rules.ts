"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { api } from "@/lib/api/client";
import type { Rule } from "@/lib/api/types";
import { queryKeys, ruleQueries } from "@/lib/queries";

export const useRules = () => useQuery(ruleQueries.list());
export const useRuleRuns = () => useQuery(ruleQueries.runs());

/** Pause/resume is optimistic: the toggle should feel instant. */
export function useSetRuleStatus() {
  const qc = useQueryClient();
  const key = ruleQueries.list().queryKey;
  return useMutation({
    mutationFn: ({ id, action }: { id: string; action: "pause" | "resume" }) => api.setRuleStatus(id, action),
    onMutate: async ({ id, action }) => {
      await qc.cancelQueries({ queryKey: key });
      const prev = qc.getQueryData(key);
      const status: Rule["status"] = action === "pause" ? "paused" : "active";
      qc.setQueryData(key, (rules) => rules?.map((r) => (r.id === id ? { ...r, status } : r)));
      return { prev };
    },
    onError: (_e, _v, ctx) => qc.setQueryData(key, ctx?.prev),
    onSettled: () => qc.invalidateQueries({ queryKey: queryKeys.rules.all }),
  });
}
