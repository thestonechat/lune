import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { send } from '@/lib/messaging';
import { vaultKeys } from '@/lib/queries';
import type { OwnerProof, VaultStatus } from '@/lib/vault/vault';

export { vaultKeys };

/** Lock state lives in the background; this mirrors it (refreshed by the `vault-changed` broadcast, see useLiveData). */
export function useVaultStatus() {
  // A cached lock state renders the first frame; the background is always asked again on open.
  return useQuery({ queryKey: vaultKeys.status, queryFn: () => send({ type: 'vault.status' }), staleTime: 5_000, refetchOnMount: 'always' });
}

function useSetStatus() {
  const client = useQueryClient();
  return (status: VaultStatus) => client.setQueryData(vaultKeys.status, status);
}

export function useUnlock() {
  const setStatus = useSetStatus();
  return useMutation({ mutationFn: (proof: OwnerProof) => send({ type: 'vault.unlock', proof }), onSuccess: setStatus });
}

export function useLock() {
  const setStatus = useSetStatus();
  return useMutation({ mutationFn: () => send({ type: 'vault.lock' }), onSuccess: setStatus });
}
