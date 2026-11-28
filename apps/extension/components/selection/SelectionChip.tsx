import { motion } from 'motion/react';
import { OrbitMark } from '@/components/ui/Brand';
import { cn } from '@/components/ui/cn';
import { fast, spring } from '@/lib/motion';
import { useFloatingPosition } from './useFloatingPosition';

/** Shared-layout id: the Save chip expands into the save card. */
export const SAVE_LAYOUT_ID = 'lune-save';

const CHIP_BOX = { width: 112, height: 32 };

interface SelectionChipProps {
  kind: 'address' | 'text';
  range: Range;
  onActivate: () => void;
}

/** Small pill at the end of a selection: "Save" for Solana addresses, a quieter "Ask Lune" for any other text. */
export function SelectionChip({ kind, range, onActivate }: SelectionChipProps) {
  const { style, offscreen } = useFloatingPosition(range, CHIP_BOX);
  const save = kind === 'address';

  return (
    <motion.button
      type="button"
      layoutId={save ? SAVE_LAYOUT_ID : undefined}
      // Never animate scroll-driven moves; the chip → card hand-off is still measured when the chip leaves.
      layoutDependency={kind}
      // Keep the page's selection and focus: the press must not collapse what the user just selected.
      onMouseDown={(e) => e.preventDefault()}
      onClick={onActivate}
      aria-label={save ? 'Save this address to Lune contacts' : 'Ask Lune about the selected text'}
      className={cn(
        'fixed inline-flex h-8 select-none items-center gap-1.5 border font-sans antialiased pr-3 pl-2 text-[13px] leading-none font-medium whitespace-nowrap shadow-[0_8px_24px_-8px_rgb(0_0_0/0.5)] transition-colors duration-150',
        save ? 'border-line bg-surface text-ink hover:border-accent/50' : 'border-line/70 bg-surface/95 text-muted hover:text-ink',
        offscreen && 'invisible',
      )}
      style={{ ...style, maxHeight: undefined, borderRadius: 999 }}
      initial={{ opacity: 0, scale: 0.8 }}
      animate={{ opacity: 1, scale: 1, transition: spring }}
      exit={{ opacity: 0, scale: 0.9, transition: fast }}
      whileTap={{ scale: 0.94 }}
      transition={spring}
    >
      <OrbitMark className={cn('size-4', save ? 'text-accent' : 'text-muted')} />
      {save ? 'Save' : 'Ask Lune'}
    </motion.button>
  );
}
