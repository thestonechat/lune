import type { Approval } from '@lune/core/contracts';
import { SwapForm, SwapSuccess, TokenPickerList, useSwapDraft, useSwapSession, type SwapPair, type SwapProposal, type SwapSide } from '@lune/ui/wallet';
import { AnimatePresence, motion } from 'motion/react';
import { useCallback, useState } from 'react';
import { ScreenHeader } from '@/components/ui/ScreenHeader';
import { Sheet } from '@/components/ui/Sheet';
import { useWithdrawApproval } from '@/hooks/useApprovalDecision';
import { fadeUp } from '@/lib/motion';
import { useRouter } from '../router';
import { SwapReviewSheet } from './swap/SwapReviewSheet';
import { useProposeSwap, useSwapQuote, useSwapSettled, useSwapTokens } from './swap/useSwap';

interface Swapped {
  approval: Approval;
  proposal: SwapProposal<Approval>;
}

/** Swap: the form with its live quote → Review (makes the approval) → password → swapped. `pair` = the pair to open on. */
export function SwapScreen({ pair }: { pair?: SwapPair }) {
  const back = useRouter((s) => s.back);
  const tokens = useSwapTokens();
  const draft = useSwapDraft(tokens.data, pair);
  const [picking, setPicking] = useState<SwapSide | null>(null);
  const [swapped, setSwapped] = useState<Swapped | null>(null);
  const session = useSwapSession({ propose: useProposeSwap(draft.request), withdraw: useWithdrawApproval() });
  const quote = useSwapQuote(draft.request, session.open || !!swapped);
  const settled = useSwapSettled();
  const closePicker = useCallback(() => setPicking(null), []);

  const onSwapped = (proposal: SwapProposal<Approval>, approval: Approval) => {
    setSwapped({ approval, proposal });
    session.finish();
    settled();
  };

  return (
    <>
      <AnimatePresence mode="wait" initial={false}>
        {swapped ? (
          <motion.div key="done" variants={fadeUp} initial="hidden" animate="show" exit="exit" className="scrollbar-thin flex flex-1 flex-col overflow-y-auto px-4 pt-2 pb-5">
            <SwapSuccess
              quote={swapped.proposal.quote}
              tokens={tokens.data}
              explorerUrl={swapped.approval.explorerUrl}
              onDone={() => useRouter.getState().reset()}
              compact
            />
          </motion.div>
        ) : (
          <motion.div key="form" variants={fadeUp} initial="hidden" animate="show" exit="exit" className="flex flex-1 flex-col overflow-hidden">
            <ScreenHeader title="Swap" onBack={back} />
            <div className="scrollbar-thin flex flex-1 flex-col overflow-y-auto px-4 pt-1 pb-4">
              <SwapForm
                draft={draft}
                quote={quote}
                onPickToken={setPicking}
                onReview={() => quote.data && session.start(quote.data)}
                compact
              />
            </div>
          </motion.div>
        )}
      </AnimatePresence>

      <Sheet open={picking !== null} onClose={closePicker} title={picking === 'buy' ? 'You receive' : 'You pay'}>
        <div className="scrollbar-thin -mx-4 max-h-[420px] overflow-y-auto px-4">
          <TokenPickerList
            tokens={tokens.data}
            selectedMint={(picking === 'buy' ? draft.buy : draft.sell)?.token.mint ?? null}
            onPick={(mint) => {
              if (picking) draft.pick(picking, mint, quote.stale ? null : quote.data?.buy);
              setPicking(null);
            }}
            compact
          />
        </div>
      </Sheet>

      <SwapReviewSheet session={session} quote={quote.data} tokens={tokens.data} onSwapped={onSwapped} />
    </>
  );
}
