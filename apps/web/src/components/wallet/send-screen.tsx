"use client";

import type { Approval } from "@lune/core/contracts";
import { isSolanaAddress } from "@lune/core/types";
import { assessAmount, baseUnitsToUsd, SendSuccess, Shimmer, toSendRequest, useSendDraft } from "@lune/ui/wallet";
import { useQueryClient } from "@tanstack/react-query";
import { ChevronLeft } from "lucide-react";
import { AnimatePresence, motion, useReducedMotion } from "motion/react";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useRef, useState } from "react";
import { BackButton, InlineTitle, Screen } from "@/components/ui/screen";
import { useContacts } from "@/hooks/use-contacts";
import { useCreateSend, useSendTokens } from "@/hooks/use-send";
import { api } from "@/lib/api/client";
import { queryKeys } from "@/lib/queries";
import { AmountStep } from "./send/amount-step";
import { RecipientStep } from "./send/recipient-step";
import { ReviewSheet } from "./send/review-sheet";

const STEPS = { recipient: 0, amount: 1, done: 2 } as const;

/** Send: recipient → amount → review sheet (Face ID) → sent. `/send?to=<address>` starts with that address typed. */
export function SendScreen() {
  const router = useRouter();
  const qc = useQueryClient();
  const reduce = useReducedMotion();
  const send = useSendDraft();
  const { draft } = send;
  const { tokens } = useSendTokens();
  const contacts = useContacts().data ?? [];
  const create = useCreateSend();
  const [reviewing, setReviewing] = useState(false);
  const [sent, setSent] = useState<Approval | null>(null);
  /** Approvals already signed or rejected: closing the sheet again leaves them alone. */
  const settled = useRef(new Set<string>());

  const { setQuery } = send;
  useEffect(() => {
    const to = new URLSearchParams(window.location.search).get("to");
    if (to && isSolanaAddress(to)) setQuery(to);
  }, [setQuery]);

  const token = tokens.find((t) => t.token.mint === draft.mint) ?? tokens[0];
  const { amount } = token ? assessAmount(draft, token) : { amount: null };
  const step = sent ? "done" : draft.recipient ? "amount" : "recipient";
  const direction = useDirection(STEPS[step]);
  const home = () => router.replace("/");

  const review = () => {
    if (!draft.recipient || !token || !amount) return;
    create.mutate(toSendRequest(draft.recipient, contacts, token, amount));
    setReviewing(true);
  };

  /** Nobody is going to sign it: take the request back (once). */
  const withdraw = useCallback(
    (open: Approval | undefined) => {
      if (open?.status !== "pending" || settled.current.has(open.id)) return;
      settled.current.add(open.id);
      void api
        .rejectApproval(open.id)
        .catch(() => undefined)
        .finally(() => qc.invalidateQueries({ queryKey: queryKeys.approvals.all }));
    },
    [qc],
  );

  const closeReview = () => {
    const open = create.data;
    // Signed and on its way: the sheet stays until the result is in.
    if (open && qc.isMutating({ mutationKey: queryKeys.approvals.decide(open.id) })) return;
    setReviewing(false);
    withdraw(open);
  };

  // The request can arrive after the sheet was closed: withdraw it then.
  const created = create.data;
  useEffect(() => {
    if (!reviewing) withdraw(created);
  }, [reviewing, created, withdraw]);

  const onSigned = (approval: Approval) => {
    settled.current.add(approval.id);
    if (approval.status !== "executed") return;
    setTimeout(() => {
      setReviewing(false);
      setSent(approval);
    }, 450);
  };

  const payload = sent?.payload.kind === "payment" ? sent.payload : null;

  return (
    <Screen tabbed={false} className="flex flex-col">
      {step !== "done" && (
        <header className="mb-5 flex min-h-11 items-center gap-1 pt-2">
          {step === "amount" ? (
            <button type="button" onClick={send.unpick} aria-label="Back" className="-ml-2.5 inline-flex size-11 items-center justify-center rounded-full text-ink transition-colors hover:bg-surface-2">
              <ChevronLeft className="size-6" aria-hidden />
            </button>
          ) : (
            <BackButton fallback="/" />
          )}
          <InlineTitle>Send</InlineTitle>
        </header>
      )}

      <AnimatePresence mode="popLayout" initial={false} custom={direction}>
        <motion.div
          key={step}
          custom={direction}
          initial={reduce ? { opacity: 0 } : { opacity: 0, x: 28 * direction }}
          animate={{ opacity: 1, x: 0, transition: { type: "spring", damping: 30, stiffness: 340 } }}
          exit={reduce ? { opacity: 0 } : { opacity: 0, x: -20 * direction, transition: { duration: 0.14 } }}
          className="flex flex-1 flex-col"
        >
          {step === "recipient" && (
            <RecipientStep query={draft.query} onQuery={send.setQuery} onPick={send.pick} />
          )}
          {step === "amount" &&
            draft.recipient &&
            (token ? (
              <AmountStep draft={send} recipient={draft.recipient} token={token} tokens={tokens} onReview={review} />
            ) : (
              <Shimmer className="mx-auto mt-24 h-16 w-48" />
            ))}
          {step === "done" && payload && (
            <div className="flex flex-1 flex-col pb-4 *:flex-1">
              <SendSuccess
                amount={payload.amount}
                to={payload.to}
                held={tokens.find((t) => t.token.mint === payload.amount.token.mint)}
                explorerUrl={sent?.explorerUrl ?? null}
                onDone={home}
              />
            </div>
          )}
        </motion.div>
      </AnimatePresence>

      {draft.recipient && token && amount && (
        <ReviewSheet
          open={reviewing}
          onClose={closeReview}
          recipient={draft.recipient}
          amount={{ token: token.token, amount: amount.toString() }}
          usd={baseUnitsToUsd(amount, token.token.decimals, token.priceUsd)}
          approval={create.isPending ? null : (create.data ?? null)}
          error={create.error?.message ?? null}
          onRetry={review}
          onSigned={onSigned}
          onDone={home}
        />
      )}
    </Screen>
  );
}

/** +1 when the step moves forward, −1 when it moves back: the slide follows. */
function useDirection(index: number): 1 | -1 {
  const [last, setLast] = useState(index);
  const [direction, setDirection] = useState<1 | -1>(1);
  if (index !== last) {
    setLast(index);
    setDirection(index > last ? 1 : -1);
  }
  return direction;
}
