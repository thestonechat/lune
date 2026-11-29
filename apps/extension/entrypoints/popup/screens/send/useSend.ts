import { isSolanaAddress } from '@lune/core/types';
import { findContact, hasPaid, recentRecipients, useDebounced, type SendRequest, type SendToken } from '@lune/ui/wallet';
import { useMutation, useQuery } from '@tanstack/react-query';
import { useCallback, useMemo, useRef, useState } from 'react';
import { useDecideApproval, useWithdrawApproval } from '@/hooks/useApprovalDecision';
import { api } from '@/lib/api/client';
import { contactKeys, queries } from '@/lib/queries';
import type { OwnerProof } from '@/lib/vault/vault';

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
 * The review sheet's lifecycle: `start` opens it at once and creates the approval (POST /api/send); `signing.sign` sends
 * the owner's proof and keeps the outcome here (executed or failed), so "Sent" shows even if the form is gone. While a
 * signature is in flight the sheet can't be dismissed. Dismissing a pending approval withdraws it, also one that lands
 * after its sheet was closed.
 */
export function useSendReview() {
  const withdraw = useWithdrawApproval();
  const reviews = useRef(0);
  /** The review on screen (null once closed): an approval made for another one is withdrawn when it lands. */
  const live = useRef<number | null>(null);
  const create = useMutation({
    mutationFn: async ({ request, review }: { request: SendRequest; review: number }) => {
      const approval = await api.createSend(request);
      if (live.current !== review) withdraw(approval.id);
      return approval;
    },
  });
  const [open, setOpen] = useState(false);
  const pending = create.data ?? null;
  const { approve } = useDecideApproval(pending?.id ?? '');
  const signed = approve.data ?? null;

  const start = (request: SendRequest) => {
    reviews.current += 1;
    live.current = reviews.current;
    approve.reset();
    setOpen(true);
    create.mutate({ request, review: reviews.current });
  };

  const signing = approve.isPending;
  const close = useCallback(() => {
    if (signing) return;
    live.current = null;
    setOpen(false);
    if (pending && !signed) withdraw(pending.id);
  }, [signing, pending, signed, withdraw]);

  /** Executed → the sheet closes (the screen shows the success); failed → it stays open on "Couldn't send". */
  const sign = (proof: OwnerProof, onError: () => void) => {
    // Closed while Touch ID was up: nothing to sign any more.
    if (!pending || live.current === null) return;
    approve.mutate(proof, {
      onSuccess: (approval) => {
        if (approval.status !== 'failed') setOpen(false);
      },
      onError,
    });
  };

  return {
    open,
    start,
    close,
    signing: { sign, pending: signing, error: approve.error, reset: approve.reset },
    approval: signed ?? pending,
    error: create.error?.message ?? null,
  };
}

export type SendSigning = ReturnType<typeof useSendReview>['signing'];
