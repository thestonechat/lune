import { motion } from 'motion/react';
import { useId, useRef, type KeyboardEvent, type ReactNode } from 'react';
import { cn } from '@/components/ui/cn';
import { spring } from '@/lib/motion';

export interface SegmentOption<T extends string | number> {
  value: T;
  label: string;
  icon?: ReactNode;
}

interface SegmentedControlProps<T extends string | number> {
  /** Accessible name of the group (e.g. "Theme"). */
  label: string;
  options: readonly SegmentOption<T>[];
  value: T;
  onChange: (value: T) => void;
  className?: string;
}

const NEXT_KEYS: Record<string, 1 | -1> = { ArrowRight: 1, ArrowDown: 1, ArrowLeft: -1, ArrowUp: -1 };

/** Radio group drawn as a segmented track; arrow keys / Home / End move the selection, the pill springs to it and the label dips on press. */
export function SegmentedControl<T extends string | number>({ label, options, value, onChange, className }: SegmentedControlProps<T>) {
  const pillId = useId();
  const buttons = useRef<(HTMLButtonElement | null)[]>([]);
  const selected = options.findIndex((o) => o.value === value);
  const focusable = selected === -1 ? 0 : selected;

  const select = (index: number) => {
    const option = options[index];
    if (!option) return;
    onChange(option.value);
    buttons.current[index]?.focus();
  };

  const onKeyDown = (e: KeyboardEvent) => {
    const step = NEXT_KEYS[e.key];
    const from = selected === -1 ? 0 : selected;
    if (step) select((from + step + options.length) % options.length);
    else if (e.key === 'Home') select(0);
    else if (e.key === 'End') select(options.length - 1);
    else return;
    e.preventDefault();
  };

  return (
    <div role="radiogroup" aria-label={label} onKeyDown={onKeyDown} className={cn('grid auto-cols-fr grid-flow-col rounded-xl border border-line bg-surface-2 p-1', className)}>
      {options.map((option, i) => {
        const checked = i === selected;
        return (
          <button
            key={String(option.value)}
            ref={(el) => {
              buttons.current[i] = el;
            }}
            type="button"
            role="radio"
            aria-checked={checked}
            tabIndex={i === focusable ? 0 : -1}
            onClick={() => select(i)}
            className={cn(
              'group relative inline-flex h-8 min-w-0 items-center justify-center gap-1.5 rounded-[9px] px-2 text-[13px] whitespace-nowrap transition-colors duration-150 [&_svg]:size-4',
              checked ? 'font-medium text-ink' : 'text-muted hover:text-ink',
            )}
          >
            {checked && (
              <motion.span layoutId={pillId} transition={spring} className="absolute inset-0 rounded-[9px] border border-line bg-surface shadow-[0_1px_3px_rgb(0_0_0/0.12)]" aria-hidden />
            )}
            <span className="relative inline-flex items-center gap-1.5 transition-transform duration-150 group-active:scale-[0.94] motion-reduce:group-active:scale-100">
              {option.icon && <span aria-hidden>{option.icon}</span>}
              {option.label}
            </span>
          </button>
        );
      })}
    </div>
  );
}
