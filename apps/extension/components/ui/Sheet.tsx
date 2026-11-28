import { X } from 'lucide-react';
import { AnimatePresence, motion } from 'motion/react';
import { useEffect, useId, useLayoutEffect, useRef, type ReactNode } from 'react';
import { fast, spring } from '@/lib/motion';
import { IconButton } from './IconButton';

interface SheetProps {
  open: boolean;
  onClose: () => void;
  title: string;
  description?: ReactNode;
  children: ReactNode;
}

const FOCUSABLE = 'button:not([disabled]), input:not([disabled]), select, textarea, a[href], [tabindex]:not([tabindex="-1"])';

/** Bottom sheet dialog: slides up from the bottom edge, traps Tab, closes on Escape / backdrop, restores focus. */
export function Sheet({ open, onClose, title, description, children }: SheetProps) {
  const titleId = useId();
  const panel = useRef<HTMLDivElement>(null);
  const close = useRef(onClose);
  useLayoutEffect(() => {
    close.current = onClose;
  });

  useEffect(() => {
    if (!open) return;
    const previous = document.activeElement as HTMLElement | null;
    const node = panel.current;
    const first = node?.querySelector<HTMLElement>('input, textarea') ?? node?.querySelector<HTMLElement>(FOCUSABLE);
    first?.focus();
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') close.current();
      if (e.key !== 'Tab' || !node) return;
      const items = [...node.querySelectorAll<HTMLElement>(FOCUSABLE)];
      const [head, tail] = [items[0], items[items.length - 1]];
      if (e.shiftKey && document.activeElement === head) {
        e.preventDefault();
        tail?.focus();
      } else if (!e.shiftKey && document.activeElement === tail) {
        e.preventDefault();
        head?.focus();
      }
    };
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('keydown', onKey);
      previous?.focus();
    };
  }, [open]);

  return (
    <AnimatePresence>
      {open && (
        <div className="fixed inset-0 z-50 flex items-end">
          <motion.div className="absolute inset-0 bg-bg/70 backdrop-blur-[2px]" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0, transition: fast }} onClick={onClose} aria-hidden />
          <motion.div
            ref={panel}
            role="dialog"
            aria-modal="true"
            aria-labelledby={titleId}
            className="scrollbar-thin relative max-h-[92%] w-full overflow-y-auto overscroll-contain rounded-t-[20px] border-t border-line bg-surface px-4 pt-3 pb-5 shadow-[0_-12px_40px_-12px_rgb(0_0_0/0.5)]"
            initial={{ y: '100%' }}
            animate={{ y: 0, transition: spring }}
            exit={{ y: '100%', transition: fast }}
          >
            <div className="mx-auto mb-2 h-1 w-9 rounded-full bg-line" aria-hidden />
            <div className="mb-3 flex items-start gap-2">
              <div className="grid min-w-0 flex-1 gap-0.5">
                <h2 id={titleId} className="text-[15px] font-semibold break-words">
                  {title}
                </h2>
                {description && <p className="text-[13px] text-muted">{description}</p>}
              </div>
              <IconButton label="Close" onClick={onClose} className="-mt-1 -mr-1">
                <X />
              </IconButton>
            </div>
            {children}
          </motion.div>
        </div>
      )}
    </AnimatePresence>
  );
}
