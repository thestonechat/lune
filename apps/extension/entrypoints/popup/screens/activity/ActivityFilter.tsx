import { motion } from 'motion/react';
import { useId } from 'react';
import { cn } from '@/components/ui/cn';
import { spring } from '@/lib/motion';

export type ActivityFilterValue = 'all' | 'ai' | 'blocked';

const OPTIONS: { value: ActivityFilterValue; label: string }[] = [
  { value: 'all', label: 'All' },
  { value: 'ai', label: 'Lune' },
  { value: 'blocked', label: 'Blocked' },
];

/** Toggle-button chip row (one pressed at a time); the ink pill springs to the pressed chip. */
export function ActivityFilter({ value, onChange }: { value: ActivityFilterValue; onChange: (next: ActivityFilterValue) => void }) {
  const pillId = useId();
  return (
    <div role="group" aria-label="Filter activity" className="flex gap-1.5">
      {OPTIONS.map((option) => {
        const active = option.value === value;
        return (
          <button
            key={option.value}
            type="button"
            aria-pressed={active}
            onClick={() => onChange(option.value)}
            className={cn(
              'relative inline-flex h-8 items-center rounded-full border px-3.5 text-[13px] font-medium transition-[color,border-color,transform] duration-150 active:scale-95 motion-reduce:active:scale-100',
              active ? 'border-ink text-bg' : 'border-line bg-surface text-muted hover:text-ink',
            )}
          >
            {active && <motion.span layoutId={pillId} transition={spring} aria-hidden className="absolute -inset-px rounded-full bg-ink" />}
            <span className="relative">{option.label}</span>
          </button>
        );
      })}
    </div>
  );
}
