import { X } from 'lucide-react';
import { motion } from 'motion/react';
import { useEffect, useId, useRef, type HTMLAttributes, type ReactNode } from 'react';
import { OrbitMark } from '@/components/ui/Brand';
import { IconButton } from '@/components/ui/IconButton';
import { fast, spring } from '@/lib/motion';
import { useFloatingPosition } from './useFloatingPosition';

export const CARD_WIDTH = 320;

export type CloseReason = 'outside';
const EXPECTED_HEIGHT = 340;

type AutoCloseHandlers = Pick<HTMLAttributes<HTMLDivElement>, 'onPointerMove' | 'onPointerLeave' | 'onFocus' | 'onBlur'>;

interface CardShellProps extends AutoCloseHandlers {
  range: Range | null;
  /** Our UI root (shadow host) — presses inside it are not "outside". */
  host: Node | null;
  /** `outside` = the user pressed somewhere in the page (they moved on). */
  onClose: (reason?: CloseReason) => void;
  /** False while a save is in flight: Escape and outside presses are ignored so the result isn't lost. */
  closable: boolean;
  /** Changes when the content swaps; focus then moves to `[data-autofocus]` (or the card itself). */
  focusKey: string;
  /** Grow out of the chip (shared layout) instead of popping in. */
  fromChip: boolean;
  /** Shared-layout id of the chip it grows out of (`saveLayoutId`). */
  layoutId: string;
  children: ReactNode;
}

/**
 * The floating card: grows out of the chip (shared layout), anchored to the selection, non-modal dialog semantics,
 * Escape / outside press closes, focus moves in on open and goes back to the page on close.
 */
export function CardShell({ range, host, onClose, closable, focusKey, fromChip, layoutId, children, ...rest }: CardShellProps) {
  const titleId = useId();
  const ref = useRef<HTMLDivElement>(null);
  const { style } = useFloatingPosition(range, { width: CARD_WIDTH, height: EXPECTED_HEIGHT });

  useEffect(() => {
    const previous = document.activeElement;
    return () => {
      // Only hand focus back if it was still ours — not when the card closed because the user clicked into the page.
      const current = document.activeElement;
      const ours = !current || current === document.body || current === host;
      if (ours && previous instanceof HTMLElement && previous !== host && previous !== document.body && previous.isConnected) previous.focus({ preventScroll: true });
    };
  }, [host]);

  useEffect(() => {
    const node = ref.current;
    (node?.querySelector<HTMLElement>('[data-autofocus]:not(:disabled)') ?? node)?.focus({ preventScroll: true });
  }, [focusKey]);

  useEffect(() => {
    if (!closable) return;
    const onPointerDown = (event: PointerEvent) => {
      if (!host || !event.composedPath().includes(host)) onClose('outside');
    };
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') onClose();
    };
    document.addEventListener('pointerdown', onPointerDown, true);
    document.addEventListener('keydown', onKeyDown);
    return () => {
      document.removeEventListener('pointerdown', onPointerDown, true);
      document.removeEventListener('keydown', onKeyDown);
    };
  }, [closable, host, onClose]);

  return (
    <motion.div
      ref={ref}
      layoutId={layoutId}
      // Re-measure only when the content swaps — scroll-driven moves must track the selection, not spring after it.
      layoutDependency={focusKey}
      role="dialog"
      aria-labelledby={titleId}
      tabIndex={-1}
      // color-scheme is set here because WXT's `:host{all:initial}` drops the theme's; the confirm frame is only
      // transparent when its scheme matches ours.
      onKeyDown={(e) => {
        // Inside the shadow root keys never reach the page (isolateEvents), so Escape is handled here too.
        if (e.key === 'Escape' && closable) {
          e.stopPropagation();
          onClose();
        }
      }}
      className="fixed grid grid-cols-1 content-start overflow-x-hidden overflow-y-auto overscroll-contain border font-sans antialiased select-none scheme-dark border-line in-data-[theme=light]:scheme-light [&_input]:select-text bg-surface text-ink shadow-[0_16px_40px_-12px_rgb(0_0_0/0.5)] outline-none scrollbar-thin"
      style={{ ...style, width: CARD_WIDTH, maxWidth: 'calc(100vw - 16px)', borderRadius: 14 }}
      initial={fromChip ? false : { opacity: 0, scale: 0.92 }}
      animate={{ opacity: 1, scale: 1, transition: spring }}
      exit={{ opacity: 0, scale: 0.96, transition: fast }}
      transition={spring}
      {...rest}
    >
      <motion.div layout layoutDependency={focusKey} className="grid min-w-0 grid-cols-1 gap-3 p-4" initial={{ opacity: 0 }} animate={{ opacity: 1, transition: { ...fast, delay: 0.06 } }}>
        <header className="-mt-1 -mr-2 flex items-center gap-2">
          <OrbitMark className="size-5 shrink-0 text-accent" />
          <h2 id={titleId} className="min-w-0 flex-1 text-[14px] leading-5 font-semibold">
            Save to Lune contacts
          </h2>
          <IconButton label="Close" onClick={() => onClose()} disabled={!closable}>
            <X />
          </IconButton>
        </header>
        {children}
      </motion.div>
    </motion.div>
  );
}
