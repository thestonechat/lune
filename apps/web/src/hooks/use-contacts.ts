"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import type { SolanaAddress } from "@lune/core/types";
import { api } from "@/lib/api/client";
import type { Contact } from "@/lib/api/types";
import { contactQueries, queryKeys } from "@/lib/queries";

export const useContacts = () => useQuery(contactQueries.list());
export const useContact = (id: string) => useQuery({ ...contactQueries.list(), select: (list) => list.find((c) => c.id === id) ?? null });
export const useLookalikeCheck = (address: string | null) => useQuery({ ...contactQueries.lookalike(address ?? ""), enabled: !!address });

/** Saved, but no owner device has confirmed it yet: Lune can't pay it. */
export const isAwaitingConfirmation = (contact: Contact) => !!contact.addresses.length && contact.addresses.every((a) => a.allowlist === "pending_add");

/**
 * Save, step 1 of 2: opens the `add_contact_address` approval (server-enforced allowlist; the AI can never add one).
 * Step 2 is the owner's Face ID on it (`ConfirmWithFaceId`). Until then the list shows the contact as waiting for it.
 */
export function useSaveContact() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ name, address }: { name: string; address: SolanaAddress }) => api.saveContact({ name, address, source: "manual" }),
    onSuccess: ({ contact }) => {
      qc.setQueryData(contactQueries.list().queryKey, (list) => list && [contact, ...list.filter((c) => c.id !== contact.id)]);
      void qc.invalidateQueries({ queryKey: queryKeys.approvals.all });
    },
  });
}
