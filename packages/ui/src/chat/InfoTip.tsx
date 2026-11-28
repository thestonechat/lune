"use client";

import { Info } from "lucide-react";
import { useId, useState } from "react";

/**
 * The "i" next to a step: click or tap shows the detailed reason inline, on its own line under the row (the row must
 * be `flex-wrap`), so it pushes the conversation down instead of covering the card below.
 */
export function InfoTip({ text, label = "Why" }: { text: string; label?: string }) {
  const [open, setOpen] = useState(false);
  const id = useId();
  return (
    <>
      <button
        type="button"
        aria-label={label}
        aria-expanded={open}
        aria-controls={open ? id : undefined}
        onClick={() => setOpen((o) => !o)}
        className="-my-1 inline-flex size-6 shrink-0 items-center justify-center rounded-full text-muted transition-colors hover:text-ink"
      >
        <Info className="size-4" aria-hidden />
      </button>
      {open && (
        <span id={id} className="basis-full pb-1 pl-6 text-[13px] leading-snug text-muted">
          {text}
        </span>
      )}
    </>
  );
}
