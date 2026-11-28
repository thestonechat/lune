import type { Approval } from '@lune/core/contracts';
import { isSolanaAddress } from '@lune/core/types';
import { findContact, hasPaid, recentRecipients, useDebounced, type SendRequest, type SendToken } from '@lune/ui/wallet';
import { useMutation, useQuery } from '@tanstack/react-query';
import { useCallback, useMemo, useState } from 'react';
import { useDecideApproval } from '@/hooks/useApprovalDecision';
import { api } from '@/lib/api/client';
import { contactKeys, queries } from '@/lib/queries';

/** Held tokens to send: the wallet's main token (tUSD) first, then the rest by value; empty holdings are left out. */
export function useSendTokens() {
  const wallet = useQuery(queries.wallet(api));
  const data = wallet.data;
  return useMemo(() => {
    const main = data?.balance.token.mint ?? null;
    const tokens: SendToken[] = (data?.portfolio.holdings ?? [])
      .filter((h) => h.amount !== '0' || h.token.mint === main)
      .sort((a, b) => Number(b.token.mint === main) - Number(a.token.mint === main) || (b.valueUsd ?? 0) - (a.valueUsd ?? 0));
    return { tokens, main };
  }, [data]);
}

/** Contacts, recent recipients, and what the server says about the address being typed (lookalike, first time). */
export function useRecipients(query: string) {
  const contacts = useQuery(queries.contacts(api));
  const activity = useQuery(queries.activity(api));
  const typed = query.trim();
  const settled = useDebounced(typed, 250);
  const address = isSolanaAddress(settled) ? settled : null;
  const check = useQuery({
    queryKey: contactKeys.check(address ?? ''),
    queryFn: () => api.checkAddress({ address: address! }),
    enabled: address !== null,
    staleTime: 0,
    retry: false,
  });

  return useMemo(() => {
    const list = contacts.data ?? [];
    const items = activity.data?.items ?? [];
    const current = address === typed;
    return {
      contacts: list,
      recents: recentRecipients(items, list),
      check: current ? check.data : undefined,
      // A new address can be picked once its check answered (or failed).
      checking: isSolanaAddress(typed) && (!current || (check.isFetching && !check.data)),
      firstTime: current && !findContact(list, typed) && !hasPaid(items, typed),
    };
  }, [contacts.data, activity.data, address, typed, check.data, check.isFetching]);
}

/**
 * The review sheet's lifecycle: `start` opens it at once and creates the approval (POST /api/send); `finish` takes the
 * approval once the password went through (executed or failed). Dismissing a pending one rejects it so it doesn't linger.
 */
export function useSendReview() {
  const create = useMutation({ mutationFn: (request: SendRequest) => api.createSend(request) });
  const [open, setOpen] = useState(false);
  const [signed, setSigned] = useState<Approval | null>(null);
  const pendingId = signed ? null : (create.data?.id ?? null);
  const reject = useDecideApproval(pendingId ?? '').reject.mutate;

  const start = (request: SendRequest) => {
    setSigned(null);
    setOpen(true);
    create.mutate(request);
  };
  const close = useCallback(() => {
    setOpen(false);
    if (pendingId) reject();
  }, [pendingId, reject]);

  /** Executed → the sheet closes (the screen shows the success); failed → it stays open on "Couldn't send". */
  const finish = (approval: Approval) => {
    setSigned(approval);
    if (approval.status !== 'failed') setOpen(false);
  };

  return { open, start, close, finish, approval: signed ?? create.data ?? null, error: create.error?.message ?? null };
}
