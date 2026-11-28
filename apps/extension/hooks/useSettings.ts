import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { DEFAULT_SETTINGS, getSettings, updateSettings, type Settings } from '@/lib/settings';

const settingsKey = ['settings'] as const;

export function useSettings() {
  const client = useQueryClient();
  const query = useQuery({ queryKey: settingsKey, queryFn: getSettings, placeholderData: DEFAULT_SETTINGS });
  const mutation = useMutation({
    mutationFn: (patch: Partial<Settings>) => updateSettings(patch),
    onSuccess: (next) => client.setQueryData(settingsKey, next),
  });
  return { settings: query.data ?? DEFAULT_SETTINGS, update: mutation.mutate, saving: mutation.isPending };
}
