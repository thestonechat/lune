import { CheckCheck, Clock3, TextQuote } from 'lucide-react';
import { AnimatePresence, motion } from 'motion/react';
import { memo } from 'react';
import { VoiceBubble } from '@lune/ui/chat';
import type { UserBlock } from '@/lib/agent/chat';
import { clip, contextSource } from '@/lib/agent/context';
import { loadVoice } from '@/lib/agent/voice';
import { fadeUp } from '@/lib/motion';

/** Sent while Lune was busy: "Lune will read this next" → "Read" once the agent picks it up. */
function Delivery({ state }: { state: 'queued' | 'read' }) {
  return (
    <AnimatePresence mode="wait" initial={false}>
      <motion.span
        key={state}
        initial={{ opacity: 0, y: 2 }}
        animate={{ opacity: 1, y: 0 }}
        exit={{ opacity: 0 }}
        className="flex items-center gap-1 text-[12px] text-muted [&_svg]:size-3.5"
      >
        {state === 'queued' ? <Clock3 aria-hidden /> : <CheckCheck aria-hidden className="text-accent" />}
        {state === 'queued' ? 'Lune will read this next' : 'Read'}
      </motion.span>
    </AnimatePresence>
  );
}

/** Primitive props so memo holds while other parts of the transcript stream. */
export const UserBubble = memo(function UserBubble({ text, context, voice, delivery }: Pick<UserBlock, 'text' | 'context' | 'voice' | 'delivery'>) {
  const source = context && contextSource(context);
  return (
    <motion.div variants={fadeUp} initial="hidden" animate="show" className="grid justify-items-end gap-1 pl-10">
      {context && (
        <p className="flex max-w-full items-center gap-1 text-[12px] text-muted">
          <TextQuote className="size-3.5 shrink-0" aria-hidden />
          <span className="sr-only">About the selection:</span>
          <span className="truncate">“{clip(context.selection, 80)}”</span>
          {source && <span className="shrink-0">· {source}</span>}
        </p>
      )}
      {voice ? (
        <VoiceBubble peaks={voice.peaks} durationMs={voice.durationMs} source={() => loadVoice(voice.audioId)} transcript={text} className="max-w-full" />
      ) : (
        <p className="rounded-[18px] rounded-br-md bg-accent-soft px-3.5 py-2 text-[14px] leading-relaxed break-words whitespace-pre-wrap text-ink">
          <span className="sr-only">You: </span>
          {text}
        </p>
      )}
      {delivery !== 'sent' && <Delivery state={delivery} />}
    </motion.div>
  );
});
