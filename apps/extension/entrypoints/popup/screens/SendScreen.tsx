import { assessAmount, SendSuccess, toSendRequest, useSendDraft } from '@lune/ui/wallet';
import { useQuery } from '@tanstack/react-query';
import { AnimatePresence, motion } from 'motion/react';
import { useState } from 'react';
import { api } from '@/lib/api/client';
import { screen } from '@/lib/motion';
import { queries } from '@/lib/queries';
import { useRouter } from '../router';
import { AmountStep } from './send/AmountStep';
import { RecipientStep } from './send/RecipientStep';
import { ReviewSheet } from './send/ReviewSheet';
import { useSendReview, useSendTokens } from './send/useSend';

const STEPS = ['recipient', 'amount', 'sent'] as const;
type Step = (typeof STEPS)[number];

/** Forward when the step moves on, back when it returns (drives the slide). */
function useDirection(step: Step): 1 | -1 {
  const [state, setState] = useState<{ step: Step; dir: 1 | -1 }>({ step, dir: 1 });
  if (state.step !== step) {
    const next = { step, dir: STEPS.indexOf(step) > STEPS.indexOf(state.step) ? (1 as const) : (-1 as const) };
    setState(next);
    return next.dir;
  }
  return state.dir;
}

/** Send: recipient → amount → review sheet (password) → sent. The draft survives going back and forth. */
export function SendScreen() {
  const back = useRouter((s) => s.back);
  const home = () => useRouter.getState().reset();
  const draft = useSendDraft();
  const { tokens, main } = useSendTokens();
  const contacts = useQuery(queries.contacts(api));
  const review = useSendReview();

  const token = tokens.find((t) => t.token.mint === draft.draft.mint) ?? tokens.find((t) => t.token.mint === main) ?? tokens[0];
  const { recipient } = draft.draft;
  const { amount } = token ? assessAmount(draft.draft, token) : { amount: null };
  const sent = review.approval?.status === 'executed' && review.approval.payload.kind === 'payment' ? { approval: review.approval, payment: review.approval.payload } : null;
  const step: Step = sent ? 'sent' : recipient ? 'amount' : 'recipient';
  const direction = useDirection(step);

  const startReview = () => {
    if (recipient && token && amount) review.start(toSendRequest(recipient, contacts.data ?? [], token, amount));
  };

  return (
    <>
      <div className="relative flex-1 overflow-hidden">
        <AnimatePresence mode="popLayout" initial={false} custom={direction}>
          <motion.div key={step} custom={direction} variants={screen} initial="enter" animate="center" exit="exit" className="absolute inset-0 flex flex-col">
            {sent ? (
              <div className="scrollbar-thin flex flex-1 flex-col overflow-y-auto px-4 pt-4 pb-5">
                <SendSuccess
                  amount={sent.payment.amount}
                  to={sent.payment.to}
                  held={tokens.find((t) => t.token.mint === sent.payment.amount.token.mint)}
                  explorerUrl={sent.approval.explorerUrl}
                  onDone={home}
                  compact
                />
              </div>
            ) : recipient && token ? (
              <AmountStep draft={draft} recipient={recipient} token={token} tokens={tokens} onReview={startReview} />
            ) : (
              <RecipientStep draft={draft} onBack={back} />
            )}
          </motion.div>
        </AnimatePresence>
      </div>
      {recipient && token && amount && (
        <ReviewSheet
          open={review.open}
          onClose={review.close}
          recipient={recipient}
          token={token}
          amount={amount}
          approval={review.approval}
          error={review.error}
          onRetry={startReview}
          signing={review.signing}
          onDone={home}
        />
      )}
    </>
  );
}
