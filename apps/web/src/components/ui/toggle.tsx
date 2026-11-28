"use client";

import { motion } from "motion/react";
import { cn } from "./cn";
import { snappy } from "./motion";

export function Toggle({ checked, onChange, label, disabled }: { checked: boolean; onChange: (next: boolean) => void; label: string; disabled?: boolean }) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      aria-label={label}
      disabled={disabled}
      onClick={() => onChange(!checked)}
      className="-m-1.5 inline-flex size-14 shrink-0 items-center justify-center disabled:opacity-45"
    >
      <span className={cn("relative h-7 w-12 rounded-full transition-colors duration-200", checked ? "bg-accent" : "bg-line")}>
        <motion.span
          className={cn("absolute top-0.5 left-0.5 size-6 rounded-full shadow transition-colors duration-200", checked ? "bg-bg" : "bg-ink")}
          initial={false}
          animate={{ x: checked ? 20 : 0 }}
          transition={snappy}
        />
      </span>
    </button>
  );
}
