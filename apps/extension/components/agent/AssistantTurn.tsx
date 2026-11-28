import { Square } from 'lucide-react';
import { motion } from 'motion/react';
import { memo, useMemo } from 'react';
import { ToolSteps, WidgetView } from '@lune/ui/chat';
import { Callout } from '@/components/ui/Callout';
import { runningTool, type TurnBlock, type TurnPart } from '@/lib/agent/chat';
import { fadeUp } from '@/lib/motion';
import { AssistantText } from './AssistantText';
import { Thinking } from './Thinking';
import { widgetAdapters } from './widgetAdapters';

type Sources = { title: string; url: string }[];

/** Memoized on the timeline item, which keeps its identity until it changes — streaming text doesn't re-render widgets. */
const Part = memo(function Part({ part, sources }: { part: TurnPart; sources?: Sources }) {
  switch (part.kind) {
    case 'assistant':
      // Said while calling tools: a progress note, not the answer.
      if (part.interim) return <p className="text-[13px] leading-snug text-muted">{part.text}</p>;
      return <AssistantText text={part.text} sources={sources} caret={part.streaming} />;
    case 'widget':
      return <WidgetView widget={part.widget} adapters={widgetAdapters} />;
    case 'notice':
      return part.status === 'failed' ? (
        <Callout tone="danger" title="Lune couldn't finish">
          {part.text ?? 'Something went wrong. Try asking again.'}
        </Callout>
      ) : (
        <p className="flex items-center gap-1.5 text-[13px] text-muted">
          <Square className="size-3 fill-current" aria-hidden />
          Stopped
        </p>
      );
  }
});

/** One agent turn: tool activity on top, then text and widgets in the order they arrived. */
export function AssistantTurn({ turn }: { turn: TurnBlock }) {
  const last = turn.parts.at(-1);
  const sources = useMemo(() => {
    for (const part of turn.parts) if (part.kind === 'widget' && part.widget.type === 'sources') return part.widget.items;
    return undefined;
  }, [turn.parts]);
  const writing = last?.kind === 'assistant' && last.streaming;
  const thinking = turn.live && !runningTool(turn) && !writing;

  return (
    <article className="grid gap-3" aria-label="Lune">
      {turn.tools.length > 0 && <ToolSteps steps={turn.tools} />}
      {turn.parts.map((part) => (
        <motion.div key={`${part.kind}:${part.id}`} variants={fadeUp} initial="hidden" animate="show" className="min-w-0">
          <Part part={part} sources={part.kind === 'assistant' ? sources : undefined} />
        </motion.div>
      ))}
      {thinking && <Thinking detail={turn.thinking} />}
    </article>
  );
}
