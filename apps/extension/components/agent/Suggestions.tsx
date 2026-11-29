import { ArrowLeftRight, Coins, Lightbulb, PieChart, Repeat, SearchCheck, Send, ShieldCheck, TrendingDown } from 'lucide-react';
import { motion } from 'motion/react';
import type { ReactNode } from 'react';
import { cn } from '@/components/ui/cn';
import { fadeUp, stagger } from '@/lib/motion';

export interface Suggestion {
  text: string;
  icon: ReactNode;
}

/** The web app's starter prompts (apps/web components/chat/suggestions.tsx), with icons. */
export const STARTER_SUGGESTIONS: Suggestion[] = [
  { text: 'Why did SOL dump this morning?', icon: <TrendingDown /> },
  { text: 'Send Nika 20 for the logo', icon: <Send /> },
  { text: 'Buy $40 of SOL', icon: <ArrowLeftRight /> },
  { text: 'DCA $10 into SOL daily', icon: <Repeat /> },
  { text: 'How am I doing?', icon: <PieChart /> },
  { text: 'Is BONK safe?', icon: <ShieldCheck /> },
];

/** When a page selection is attached. */
export const SELECTION_SUGGESTIONS: Suggestion[] = [
  { text: 'Explain this', icon: <Lightbulb /> },
  { text: 'Is this claim true?', icon: <SearchCheck /> },
  { text: "What's this token?", icon: <Coins /> },
];

/** `disabled` while a picked one is on its way, so a double click sends once. */
export function Suggestions({ items, onPick, disabled, className }: { items: Suggestion[]; onPick: (text: string) => void; disabled?: boolean; className?: string }) {
  return (
    <motion.ul key={items[0]?.text} variants={stagger} initial="hidden" animate="show" aria-label="Suggestions" className={cn('flex flex-wrap gap-2', className)}>
      {items.map((s) => (
        <motion.li key={s.text} variants={fadeUp} className="max-w-full">
          <button
            type="button"
            onClick={() => onPick(s.text)}
            disabled={disabled}
            className="inline-flex min-h-8 max-w-full items-center gap-1.5 rounded-full border border-line bg-surface px-3 py-1.5 text-left text-[13px] leading-snug text-ink transition-colors hover:border-accent/50 hover:bg-surface-2 disabled:pointer-events-none disabled:opacity-45 [&_svg]:size-4 [&_svg]:shrink-0 [&_svg]:text-accent"
          >
            {s.icon}
            {s.text}
          </button>
        </motion.li>
      ))}
    </motion.ul>
  );
}
