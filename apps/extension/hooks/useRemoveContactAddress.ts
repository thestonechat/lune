import type { Contact } from '@lune/core/contracts';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { send } from '@/lib/messaging';
import { contactKeys, serverDomains } from '@/lib/queries';

/**
 * Removes a saved address, so the AI can no longer pay it. The background confirms it with the owner key; the address
 * leaves the list at once and comes back if that fails.
 */
export function useRemoveContactAddress() {
  const client = useQueryClient();
  return useMutation({
    mutationFn: (addressId: string) => send({ type: 'contacts.removeAddress', addressId }),
    onMutate: async (addressId) => {
      await client.cancelQueries({ queryKey: contactKeys.list() });
      const previous = client.getQueryData<Contact[]>(contactKeys.list());
      client.setQueryData<Contact[]>(contactKeys.list(), (contacts) =>
        contacts?.map((c) => ({ ...c, addresses: c.addresses.filter((a) => a.id !== addressId) })),
      );
      return previous;
    },
    onError: (_error, _addressId, previous) => client.setQueryData(contactKeys.list(), previous),
    onSettled: () => Promise.all(serverDomains.map((key) => client.invalidateQueries({ queryKey: key }))),
  });
}
