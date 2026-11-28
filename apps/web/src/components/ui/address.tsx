"use client";

import { Check, Copy } from "lucide-react";
import { AnimatePresence, motion } from "motion/react";
import { useEffect, useState } from "react";
import { shortAddress } from "@/lib/format";
import { cn } from "./cn";
import { press, snappy } from "./motion";

const iconSwap = { initial: { opacity: 0, scale: 0.5 }, animate: { opacity: 1, scale: 1 }, exit: { opacity: 0, scale: 0.5 }, transition: snappy };

/** Solana address in Geist Mono. `full` groups it in fours so a human can compare it. */
export function AddressText({ address, full = false, copyable = false, className }: { address: string; full?: boolean; copyable?: boolean; className?: string }) {
  const [copied, setCopied] = useState(false);
  const text = full ? address.match(/.{1,4}/g)!.join(" ") : shortAddress(address);
  useEffect(() => {
    if (!copied) return;
    const t = setTimeout(() => setCopied(false), 1200);
    return () => clearTimeout(t);
  }, [copied]);
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(address);
      setCopied(true);
    } catch {
      // clipboard blocked — nothing to do
    }
  };
  return (
    <span className={cn("inline-flex min-w-0 items-center gap-1 font-mono text-[13px] tracking-tight", className)}>
      <span className={cn(full ? "break-words" : "truncate")} title={address}>
        {text}
      </span>
      {copyable && (
        <button
          type="button"
          onClick={copy}
          aria-label={copied ? "Address copied" : "Copy address"}
          className={cn("-my-3 grid size-11 shrink-0 place-items-center rounded-full text-muted transition-[color,transform] duration-150 hover:text-ink", press)}
        >
          <AnimatePresence initial={false}>
            <motion.span key={copied ? "copied" : "copy"} className="flex [grid-area:1/1]" {...iconSwap}>
              {copied ? <Check className="size-4 text-ok" aria-hidden /> : <Copy className="size-4" aria-hidden />}
            </motion.span>
          </AnimatePresence>
        </button>
      )}
    </span>
  );
}
