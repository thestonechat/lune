import { TextQuote, X } from 'lucide-react';
import { motion } from 'motion/react';
import { IconButton } from '@/components/ui/IconButton';
import { clip, contextSource, type SelectionContext } from '@/lib/agent/context';
import { fadeUp } from '@/lib/motion';

/** The selection handed over from a web page ("Ask Lune about …"); sent along with the next message. */
export function ContextChip({ context, onDismiss }: { context: SelectionContext; onDismiss: () => void }) {
  const source = contextSource(context);
  return (
    <motion.div variants={fadeUp} initial="hidden" animate="show" exit="exit" className="flex items-start gap-2 rounded-xl border border-line bg-surface-2 py-1.5 pr-1 pl-3">
      <TextQuote className="mt-2 size-4 shrink-0 text-accent" aria-hidden />
      <p className="line-clamp-3 min-w-0 flex-1 py-1.5 text-[13px] leading-snug">
        <span className="text-muted">About: </span>“{clip(context.selection, 110)}”{source && <span className="text-muted"> · {source}</span>}
      </p>
      <IconButton label="Remove selected text" onClick={onDismiss}>
        <X />
      </IconButton>
    </motion.div>
  );
}
