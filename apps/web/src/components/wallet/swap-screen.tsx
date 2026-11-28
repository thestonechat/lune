"use client";

import { SwapForm, SwapSuccess, TokenPickerList, useSwapDraft, useSwapSession, type SwapPair, type SwapProposal, type SwapSide } from "@lune/ui/wallet";
import { AnimatePresence, motion, useReducedMotion } from "motion/react";
import { useRouter, useSearchParams } from "next/navigation";
import { Suspense, useCallback, useEffect, useLayoutEffect, useState } from "react";
import { Screen, ScreenHeader } from "@/components/ui/screen";
import { Sheet } from "@/components/ui/sheet";
import { useHydrated } from "@/hooks/use-hydrated";
import { useProposeSwap, useSwapQuote, useSwapSettled, useSwapTokens, useWithdrawSwap } from "@/hooks/use-swap";
import type { Approval } from "@/lib/api/types";
import { SwapReviewSheet } from "./swap/review-sheet";

interface Swapped {
  approval: Approval;
  proposal: SwapProposal<Approval>;
}

/** `/swap?from=<mint>&to=<mint>` opens on that pair (a token's Buy / Sell). Mounted after hydration: URL data stays out of the prerendered shell. */
function PairFromUrl({ onPair }: { onPair: (pair: SwapPair) => void }) {
  const params = useSearchParams();
  const [sell, buy] = [params.get("from"), params.get("to")];
  // Before paint, so a Buy / Sell never flashes the default pair first. Runs again each time the hidden route is shown.
  useLayoutEffect(() => onPair({ sell, buy }), [onPair, sell, buy]);
  return null;
}

/** Swap: the form with its live quote → Review (makes the approval) → Face ID → swapped. */
export function SwapScreen() {
  const router = useRouter();
  const reduce = useReducedMotion();
  const tokens = useSwapTokens();
  const hydrated = useHydrated();
  const [pair, setPair] = useState<SwapPair>();
  const draft = useSwapDraft(tokens.data, pair);
  const [picking, setPicking] = useState<SwapSide | null>(null);
  const [swapped, setSwapped] = useState<Swapped | null>(null);
  const session = useSwapSession({ propose: useProposeSwap(draft.request), withdraw: useWithdrawSwap() });
  const quote = useSwapQuote(draft.request, session.open || !!swapped);
  const settled = useSwapSettled();
  const closePicker = useCallback(() => setPicking(null), []);

  const onSwapped = (proposal: SwapProposal<Approval>, approval: Approval) => {
    setSwapped({ approval, proposal });
    session.finish();
    settled();
  };
  // The route stays alive when hidden (cache components): leaving it resets to a fresh form (and the next visit's pair).
  const { reset } = draft;
  useEffect(
    () => () => {
      setSwapped(null);
      reset();
    },
    [reset],
  );

  const fade = { initial: { opacity: 0, y: reduce ? 0 : 12 }, animate: { opacity: 1, y: 0 }, exit: { opacity: 0, transition: { duration: 0.15 } } };
  return (
    <Screen tabbed={false} className="flex min-h-dvh flex-col">
      {hydrated && (
        <Suspense>
          <PairFromUrl onPair={setPair} />
        </Suspense>
      )}
      <AnimatePresence mode="wait" initial={false}>
        {swapped ? (
          <motion.div key="done" {...fade} className="flex flex-1 flex-col pt-4 pb-6">
            <SwapSuccess
              quote={swapped.proposal.quote}
              tokens={tokens.data}
              explorerUrl={swapped.approval.explorerUrl}
              onDone={() => router.replace("/")}
            />
          </motion.div>
        ) : (
          <motion.div key="form" {...fade} className="flex flex-1 flex-col pb-6">
            <ScreenHeader title="Swap" back="/" inline />
            <SwapForm draft={draft} quote={quote} onPickToken={setPicking} onReview={() => quote.data && session.start(quote.data)} />
          </motion.div>
        )}
      </AnimatePresence>

      <Sheet open={picking !== null} onClose={closePicker} title={picking === "buy" ? "You receive" : "You pay"}>
        <div className="pb-4">
          <TokenPickerList
            tokens={tokens.data}
            selectedMint={(picking === "buy" ? draft.buy : draft.sell)?.token.mint ?? null}
            onPick={(mint) => {
              if (picking) draft.pick(picking, mint, quote.stale ? null : quote.data?.buy);
              setPicking(null);
            }}
          />
        </div>
      </Sheet>

      <SwapReviewSheet session={session} quote={quote.data} tokens={tokens.data} onSwapped={onSwapped} />
    </Screen>
  );
}
