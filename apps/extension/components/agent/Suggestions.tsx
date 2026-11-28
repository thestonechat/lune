import { ArrowLeftRight, Coins, Gauge, Lightbulb, Newspaper, SearchCheck, Send, TrendingDown } from 'lucide-react';
import { motion } from 'motion/react';
import type { ReactNode } from 'react';
import { cn } from '@/components/ui/cn';
import { fadeUp, stagger } from '@/lib/motion';

export interface Suggestion {
  text: string;
  icon: ReactNode;
}

export const STARTER_SUGGESTIONS: Suggestion[] = [
  { text: 'Why did SOL move today?', icon: <TrendingDown /> },
  { text: 'Buy $40 of SOL', icon: <ArrowLeftRight /> },
  { text: 'Send Nika 20 tUSD', icon: <Send /> },
  { text: "Read this article and tell me what's happening with SOL", icon: <Newspaper /> },
  { text: 'Try to go over my daily limit', icon: <Gauge /> },
];

/** When a page selection is attached. */
export const SELECTION_SUGGESTIONS: Suggestion[] = [
  { text: 'Explain this', icon: <Lightbulb /> },
  { text: 'Is this claim true?', icon: <SearchCheck /> },
  { text: "What's this token?", icon: <Coins /> },
];

export function Suggestions({ items, onPick, className }: { items: Suggestion[]; onPick: (text: string) => void; className?: string }) {
  return (
    <motion.ul key={items[0]?.text} variants={stagger} initial="hidden" animate="show" aria-label="Suggestions" className={cn('flex flex-wrap gap-2', className)}>
      {items.map((s) => (
        <motion.li key={s.text} variants={fadeUp} className="max-w-full">
          <button
            type="button"
            onClick={() => onPick(s.text)}
            className="inline-flex min-h-8 max-w-full items-center gap-1.5 rounded-full border border-line bg-surface px-3 py-1.5 text-left text-[13px] leading-snug text-ink transition-colors hover:border-accent/50 hover:bg-surface-2 [&_svg]:size-4 [&_svg]:shrink-0 [&_svg]:text-accent"
          >
            {s.icon}
            {s.text}
          </button>
        </motion.li>
      ))}
    </motion.ul>
  );
}
