"use client";

import { X } from "lucide-react";
import { AnimatePresence, motion } from "motion/react";
import { useEffect, useId, useLayoutEffect, useRef, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { useHydrated } from "@/hooks/use-hydrated";
import { duration, sheetSpring } from "./motion";

/** Bottom sheet with scrim, Escape-to-close and focus return. Closes when its route is hidden (Activity). */
export function Sheet({ open, onClose, title, children }: { open: boolean; onClose: () => void; title: string; children: ReactNode }) {
  const titleId = useId();
  const panel = useRef<HTMLDivElement>(null);
  const closeRef = useRef(onClose);
  const mounted = useHydrated();

  useEffect(() => {
    closeRef.current = onClose;
  });
  useLayoutEffect(() => () => closeRef.current(), []);

  useEffect(() => {
    if (!open) return;
    const previous = document.activeElement as HTMLElement | null;
    panel.current?.focus();
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && closeRef.current();
    document.addEventListener("keydown", onKey);
    const overflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      document.removeEventListener("keydown", onKey);
      document.body.style.overflow = overflow;
      previous?.focus();
    };
  }, [open]);

  if (!mounted) return null;
  return createPortal(
    <AnimatePresence>
      {open && (
        <div className="fixed inset-0 z-50 flex items-end justify-center">
          <motion.div
            className="absolute inset-0 bg-bg/75 backdrop-blur-sm"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0, transition: { duration: duration.fast } }}
            onClick={onClose}
          />
          <motion.div
            ref={panel}
            role="dialog"
            aria-modal="true"
            aria-labelledby={titleId}
            tabIndex={-1}
            className="relative max-h-[88dvh] w-full max-w-md overflow-y-auto rounded-t-[28px] border border-b-0 border-line bg-surface px-gutter pt-3 pb-safe outline-none"
            initial={{ y: "100%" }}
            animate={{ y: 0, transition: sheetSpring }}
            exit={{ y: "100%", transition: { duration: duration.base, ease: "easeIn" } }}
          >
            <div aria-hidden className="mx-auto mb-2 h-1.5 w-10 rounded-full bg-line" />
            <div className="mb-4 flex items-center justify-between gap-3">
              <h2 id={titleId} className="font-display text-[26px] leading-tight">
                {title}
              </h2>
              <button type="button" onClick={onClose} aria-label="Close" className="-mr-2 inline-flex size-11 items-center justify-center rounded-full text-muted hover:bg-surface-2 hover:text-ink">
                <X className="size-5" aria-hidden />
              </button>
            </div>
            {children}
          </motion.div>
        </div>
      )}
    </AnimatePresence>,
    document.body,
  );
}
