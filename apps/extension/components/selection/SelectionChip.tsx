import type { LookalikeCheck } from '@lune/core/contracts';
import type { SolanaAddress } from '@lune/core/types';
import { Check } from 'lucide-react';
import { AnimatePresence, motion } from 'motion/react';
import { OrbitMark } from '@/components/ui/Brand';
import { cn } from '@/components/ui/cn';
import { fast, spring } from '@/lib/motion';
import { useAddressCheck } from './useAddressCheck';
import { useFloatingPosition } from './useFloatingPosition';

/** Shared-layout id: an address's Save chip expands into its save card. */
export const saveLayoutId = (address: SolanaAddress | null) => `lune-save-${address ?? 'text'}`;

/**
 * Compact enough to sit after an address on its line (stacked lines of addresses included) — and one size whether the
 * address is saved or not: the chip's box is what a page can measure (hit-testing finds our host), its content is not.
 */
const CHIP_BOX = { width: 76, height: 26, beside: true };

interface SelectionChipProps {
  address: SolanaAddress;
  range: Range;
  /** Opens the save card, handing over the contacts check when it already answered. */
  onActivate: (check: LookalikeCheck | null) => void;
}

/** Small pill next to an address on the page: "Save", or "Saved" with a check once it is a contact (the card says whose). */
export function SelectionChip({ address, range, onActivate }: SelectionChipProps) {
  const check = useAddressCheck(address);
  const saved = check?.verdict === 'known' && !!check.matches[0]?.contact;
  const { style, offscreen } = useFloatingPosition(range, CHIP_BOX);

  return (
    <motion.button
      type="button"
      layoutId={saveLayoutId(address)}
      // Never animate scroll-driven moves; the chip → card hand-off (and the Save → Saved swap) are still measured.
      layoutDependency={saved}
      // Keep the page's selection and focus: the press must not collapse what the user just selected.
      onMouseDown={(e) => e.preventDefault()}
      onClick={() => onActivate(check)}
      aria-label={saved ? 'Saved in your Lune contacts' : 'Save this address to Lune contacts'}
      className={cn(
        'fixed inline-flex h-[26px] select-none items-center justify-center overflow-hidden border border-line bg-surface font-sans text-[12.5px] leading-none font-medium whitespace-nowrap text-ink antialiased shadow-[0_8px_24px_-8px_rgb(0_0_0/0.5)] transition-colors duration-150 hover:border-accent/50',
        offscreen && 'invisible',
      )}
      // A pill at 26px; a real (not 999) radius keeps the morph into the card's 14px corners from ballooning.
      style={{ ...style, maxHeight: undefined, width: CHIP_BOX.width, borderRadius: 13 }}
      initial={{ opacity: 0, scale: 0.8 }}
      animate={{ opacity: 1, scale: 1, transition: spring }}
      exit={{ opacity: 0, scale: 0.9, transition: fast }}
      whileTap={{ scale: 0.94 }}
      transition={spring}
    >
      <AnimatePresence initial={false} mode="popLayout">
        {saved ? (
          <motion.span key="saved" className="flex items-center gap-1.5" initial={{ opacity: 0, y: 6 }} animate={{ opacity: 1, y: 0, transition: spring }} exit={{ opacity: 0, transition: fast }}>
            <span className="grid size-4 shrink-0 place-items-center rounded-full bg-ok/15 text-ok" aria-hidden>
              <Check className="size-3" strokeWidth={3} />
            </span>
            Saved
          </motion.span>
        ) : (
          <motion.span key="save" className="flex items-center gap-1.5" exit={{ opacity: 0, y: -6, transition: fast }}>
            <OrbitMark className="size-4 text-accent" />
            Save
          </motion.span>
        )}
      </AnimatePresence>
    </motion.button>
  );
}
