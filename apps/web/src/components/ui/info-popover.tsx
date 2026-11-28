"use client";

import { Info } from "lucide-react";
import { AnimatePresence, motion } from "motion/react";
import { useEffect, useId, useRef, useState, type ReactNode } from "react";
import { cn } from "./cn";
import { duration, easeOut, press } from "./motion";

/**
 * An (i) button that shows a short note beneath it. Disclosure pattern: `aria-expanded` + `aria-controls`; closes on
 * a tap outside or Escape (focus back on the button). The note drops below the nearest positioned ancestor, so put
 * it in a `relative` row.
 */
export function InfoPopover({ label, children }: { label: string; children: ReactNode }) {
  const [open, setOpen] = useState(false);
  const id = useId();
  const root = useRef<HTMLSpanElement>(null);
  const button = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    if (!open) return;
    const onDown = (e: PointerEvent) => !root.current?.contains(e.target as Node) && setOpen(false);
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== "Escape") return;
      setOpen(false);
      button.current?.focus();
    };
    document.addEventListener("pointerdown", onDown);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("pointerdown", onDown);
      document.removeEventListener("keydown", onKey);
    };
  }, [open]);

  return (
    <span ref={root} className="contents">
      <button
        ref={button}
        type="button"
        aria-label={label}
        aria-expanded={open}
        aria-controls={id}
        onClick={() => setOpen((o) => !o)}
        className={cn("inline-flex size-11 shrink-0 items-center justify-center rounded-full transition-[color,transform] duration-150 hover:text-ink", open ? "text-ink" : "text-muted", press)}
      >
        <Info className="size-5" aria-hidden />
      </button>
      <AnimatePresence>
        {open && (
          <motion.div
            id={id}
            className="absolute top-full left-0 z-20 mt-1 max-w-xs origin-top-left rounded-2xl border border-line bg-surface-2 px-4 py-3 text-[14px] leading-snug text-ink text-pretty shadow-[0_12px_32px_-12px] shadow-bg"
            initial={{ opacity: 0, scale: 0.96, y: -4 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={{ opacity: 0, scale: 0.96, y: -4 }}
            transition={{ duration: duration.fast, ease: easeOut }}
          >
            {children}
          </motion.div>
        )}
      </AnimatePresence>
    </span>
  );
}
