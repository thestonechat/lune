"use client";

import { useMutation } from "@tanstack/react-query";
import { isSolanaAddress } from "@lune/core/types";
import { findContact, hasPaid, recentRecipients, type SendRequest, type SendToken, useDebounced } from "@lune/ui/wallet";
import { useMemo } from "react";
import { api } from "@/lib/api/client";
import { useActivity } from "./use-activity";
import { useContacts, useLookalikeCheck } from "./use-contacts";
import { useWalletOverview } from "./use-wallet";

/** Held tokens to send, the wallet's main token first; `fallback` = that main token. */
export function useSendTokens() {
  const { data, isPending } = useWalletOverview();
  return useMemo(() => {
    const main = data?.balance.token.mint;
    const tokens: SendToken[] = (data?.portfolio.holdings ?? [])
      .filter((h) => h.amount !== "0" || h.token.mint === main)
      .sort((a, b) => Number(b.token.mint === main) - Number(a.token.mint === main) || (b.valueUsd ?? 0) - (a.valueUsd ?? 0));
    return { tokens, isPending };
  }, [data, isPending]);
}

/** Contacts, recent recipients, and what we know about the address being typed (lookalike check, first time). */
export function useRecipients(query: string) {
  const contacts = useContacts();
  const activity = useActivity();
  const typed = useDebounced(query.trim(), 250);
  const address = isSolanaAddress(typed) ? typed : null;
  const check = useLookalikeCheck(address);

  return useMemo(() => {
    const list = contacts.data ?? [];
    const items = activity.data ?? [];
    return {
      contacts: list,
      recents: recentRecipients(items, list),
      check: address === query.trim() ? check.data : undefined,
      // Wait for the check (or its failure) before a new address can be picked.
      checking: isSolanaAddress(query.trim()) && (address !== query.trim() || check.isFetching),
      firstTime: !!address && !findContact(list, address) && !hasPaid(items, address),
    };
  }, [contacts.data, activity.data, address, query, check.data, check.isFetching]);
}

/** POST /api/send → the `payment` approval (simulated, with warnings) the owner then signs. */
export const useCreateSend = () => useMutation({ mutationFn: (request: SendRequest) => api.createSend(request) });
