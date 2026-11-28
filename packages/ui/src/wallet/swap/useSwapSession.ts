import { useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";
import type { SwapQuote } from "../types";
import { movedMeaningfully } from "./quoteMath";

/** Seconds before its quote runs out that a review renews the approval: room for Face ID or a password to finish. */
export const RENEW_AT_SECONDS = 8;

/** Why a quote can't be had, as the form says it. */
export const QUOTE_ERRORS = { noRoute: "No route for this pair", unavailable: "Can't get a price right now" } as const;

export interface SwapProposal<A extends { id: string }> {
  /** The quote the approval was made from: what the review shows. */
  quote: SwapQuote;
  approval: A;
}

/**
 * The review → sign part of a swap, shared by both apps; they bring the server calls. Every approval it makes is either
 * signed or withdrawn: a review closed (or left) unsigned, a proposal that lands after its review was closed, the one a
 * renewal replaces, and a renewal that lands while the old one is being signed are all withdrawn. A renewal happens in
 * the background: the proposal on screen stays signable until the new one replaces it. While a signature is in flight
 * the review can't be dismissed, so its outcome always reaches `onSwapped`.
 */
export function useSwapSession<A extends { id: string }>({
  propose,
  withdraw,
}: {
  /** Makes the approval from `base` (re-quoting first if it is about to expire). */
  propose: (base: SwapQuote) => Promise<SwapProposal<A>>;
  withdraw: (approvalId: string) => void;
}) {
  const [open, setOpen] = useState(false);
  const [proposal, setProposal] = useState<SwapProposal<A> | null>(null);
  /** Making the first approval (nothing to sign yet). */
  const [creating, setCreating] = useState(false);
  /** Replacing the proposal on screen with a fresh one (it stays signable meanwhile). */
  const [renewing, setRenewing] = useState(false);
  /** The last renewal changed what arrives by more than a rounding: worth a second look before signing. */
  const [moved, setMoved] = useState(false);
  const [error, setError] = useState<Error | null>(null);

  const session = useRef(0);
  /** The session whose approval is being made (one at a time per session). */
  const inflight = useRef(-1);
  const signing = useRef(false);
  const base = useRef<SwapQuote | null>(null);
  const current = useRef<SwapProposal<A> | null>(null);
  const calls = useRef({ propose, withdraw });
  useLayoutEffect(() => {
    calls.current = { propose, withdraw };
  });
  const show = useCallback((next: SwapProposal<A> | null) => {
    current.current = next;
    setProposal(next);
  }, []);

  const run = useCallback(
    (quote: SwapQuote, replaces: SwapProposal<A> | null) => {
      const id = session.current;
      if (inflight.current === id) return;
      inflight.current = id;
      (replaces ? setRenewing : setCreating)(true);
      setError(null);
      calls.current.propose(quote).then(
        (next) => {
          if (inflight.current === id) inflight.current = -1;
          if (session.current !== id) return calls.current.withdraw(next.approval.id);
          setCreating(false);
          setRenewing(false);
          if (replaces) {
            // The owner already started signing the one on screen: that one stands.
            if (signing.current) return calls.current.withdraw(next.approval.id);
            calls.current.withdraw(replaces.approval.id);
            setMoved(movedMeaningfully(replaces.quote, next.quote));
          }
          show(next);
        },
        (failure: unknown) => {
          if (inflight.current === id) inflight.current = -1;
          if (session.current !== id) return;
          setError(failure instanceof Error ? failure : new Error("Couldn't get this swap ready."));
          setCreating(false);
          setRenewing(false);
        },
      );
    },
    [show],
  );

  /** Review tapped: open the sheet and make the approval. */
  const start = useCallback(
    (quote: SwapQuote) => {
      session.current += 1;
      signing.current = false;
      base.current = quote;
      show(null);
      setMoved(false);
      setOpen(true);
      run(quote, null);
    },
    [run, show],
  );

  /** Renew: a fresh quote and a new approval in the background (or after a failure); the old approval is withdrawn. */
  const requote = useCallback(() => {
    const from = current.current;
    const quote = from?.quote ?? base.current;
    if (quote && !signing.current) run(quote, from);
  }, [run]);

  const leave = useCallback(() => {
    session.current += 1;
    const pending = current.current;
    if (pending && !signing.current) calls.current.withdraw(pending.approval.id);
  }, []);

  /** Close the review. Ignored while a signature is in flight. */
  const close = useCallback(() => {
    if (signing.current) return;
    leave();
    setOpen(false);
    show(null);
    setError(null);
    setCreating(false);
    setRenewing(false);
  }, [leave, show]);

  /** Call `signingStarted` synchronously in the sign tap, before the signature starts; `signingEnded` when it fails. */
  const signingStarted = useCallback(() => void (signing.current = true), []);
  const signingEnded = useCallback(() => void (signing.current = false), []);

  /** Signed and executed: the review closes for good. */
  const finish = useCallback(() => {
    session.current += 1;
    setOpen(false);
  }, []);

  useEffect(() => leave, [leave]);

  return { open, proposal, creating, renewing, moved, error, start, requote, close, signingStarted, signingEnded, finish };
}

export type SwapSession<A extends { id: string }> = ReturnType<typeof useSwapSession<A>>;
