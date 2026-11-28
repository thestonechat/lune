import type { Rule } from '@lune/core/contracts';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { api } from '@/lib/api/client';
import { queries, ruleKeys } from '@/lib/queries';

export function useRules() {
  return useQuery(queries.rules(api));
}

/** Pause or resume a rule; the switch flips at once and flips back if the server refuses. */
export function useSetRuleStatus() {
  const client = useQueryClient();
  return useMutation({
    mutationFn: ({ id, action }: { id: string; action: 'pause' | 'resume' }) => api.setRuleStatus(id, action),
    onMutate: async ({ id, action }) => {
      await client.cancelQueries({ queryKey: ruleKeys.list() });
      const previous = client.getQueryData<Rule[]>(ruleKeys.list());
      const status: Rule['status'] = action === 'pause' ? 'paused' : 'active';
      client.setQueryData<Rule[]>(ruleKeys.list(), (rules) => rules?.map((r) => (r.id === id ? { ...r, status } : r)));
      return previous;
    },
    onError: (_error, _input, previous) => client.setQueryData(ruleKeys.list(), previous),
    onSettled: () => client.invalidateQueries({ queryKey: ruleKeys.all }),
  });
}
