import { RuleLabel } from '@lune/ui/chat';
import { ArrowDown } from 'lucide-react';
import { AnimatePresence, motion } from 'motion/react';
import { Children, useEffect, type ReactNode } from 'react';
import { useStickToBottom } from '@/hooks/useStickToBottom';
import type { ChatBlock } from '@/lib/agent/chat';
import { fast, spring } from '@/lib/motion';
import { AssistantTurn } from './AssistantTurn';
import { UserBubble } from './UserBubble';

/**
 * The transcript. Follows the stream unless the user scrolls up; then offers "Jump to latest".
 * `pending`: voice messages still transcribing or sending, after the conversation.
 */
export function MessageList({ blocks, running, pending }: { blocks: ChatBlock[]; running: boolean; pending?: ReactNode }) {
  const { scrollRef, contentRef, following, scrollToBottom } = useStickToBottom<HTMLDivElement, HTMLDivElement>();
  // A rule's turn (the morning brief) arriving doesn't pull a reader who scrolled up.
  const lastUserId = blocks.findLast((b) => b.kind === 'user' && !b.rule)?.id;
  const pendingCount = Children.count(pending);

  // Sending something (typed or a recording on its way) always brings the conversation back into view.
  useEffect(() => {
    if (lastUserId || pendingCount) scrollToBottom();
  }, [lastUserId, pendingCount, scrollToBottom]);

  return (
    <div className="relative min-h-0 flex-1">
      <div ref={scrollRef} className="h-full overflow-y-auto overscroll-contain scrollbar-thin">
        {/* aria-busy holds screen-reader announcements until the streamed answer is complete. */}
        <div ref={contentRef} role="log" aria-label="Conversation with Lune" aria-busy={running} className="mx-auto grid w-full max-w-[560px] gap-6 px-4 pt-4 pb-6">
          {blocks.map((b) =>
            b.kind === 'turn' ? (
              <AssistantTurn key={b.id} turn={b} />
            ) : b.rule ? (
              <RuleLabel key={b.id} name={b.text} at={b.at} className="motion-safe:animate-rise" />
            ) : (
              <UserBubble key={b.id} text={b.text} context={b.context} voice={b.voice} delivery={b.delivery} />
            ),
          )}
          {pending}
        </div>
      </div>
      <AnimatePresence>
        {!following && (
          <motion.div
            className="pointer-events-none absolute inset-x-0 bottom-3 flex justify-center"
            initial={{ opacity: 0, y: 6 }}
            animate={{ opacity: 1, y: 0, transition: spring }}
            exit={{ opacity: 0, y: 6, transition: fast }}
          >
            <button
              type="button"
              onClick={scrollToBottom}
              className="pointer-events-auto inline-flex h-8 items-center gap-1.5 rounded-full border border-line bg-surface px-3 text-[13px] font-medium text-ink shadow-[0_8px_24px_-8px_rgb(0_0_0/0.45)] transition-colors hover:border-accent/50"
            >
              <ArrowDown className="size-3.5" aria-hidden />
              Jump to latest
            </button>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}
