"use client";

import { ExternalLink, ShieldAlert } from "lucide-react";
import { motion } from "motion/react";
import type { ActivityItem } from "@/lib/api/types";
import { formatAmountsIn, formatDateTime, formatMoney, shortAddress } from "@/lib/format";
import { buttonClass } from "@/components/ui/button";

export type BlockedItem = Extract<ActivityItem, { type: "blocked" }>;

const because: Record<BlockedItem["reason"], string> = {
  limit_exceeded: " because it's over your daily cap",
  destination_not_allowed: " because that address isn't in your contacts",
  other: "",
};

/**
 * "Failed to send 1,342.18 tUSD to 9XeV…tR7x because it's over your daily cap." Any other reason is the server's own
 * words: "Failed to send 0.5 tSOL to Nika. The wallet holds 0.1 tSOL, less than this payment."
 */
function sentence(item: BlockedItem) {
  const what = item.amount ? formatMoney(item.amount) : "money";
  const to = item.counterparty ? ` to ${item.counterparty.name ?? shortAddress(item.counterparty.address)}` : "";
  const why = item.reason === "other" && item.errorMessage ? ` ${formatAmountsIn(item.errorMessage)}` : "";
  return `Failed to send ${what}${to}${because[item.reason]}.${why}`;
}

/** Over the cap → the chain rejected a real transaction. Unknown recipient → Lune's server never signed one. */
export function BlockedDetail({ item }: { item: BlockedItem }) {
  return (
    <div className="space-y-4 pt-2">
      <motion.section
        initial={{ opacity: 0, scale: 0.97 }}
        animate={{ opacity: 1, scale: 1, transition: { duration: 0.35, ease: "easeOut" } }}
        className="rounded-[22px] border-2 border-danger/50 bg-danger/10 px-5 pt-7 pb-6 text-center"
      >
        <span className="mx-auto inline-flex size-20 items-center justify-center rounded-full bg-danger/20 text-danger">
          <ShieldAlert className="size-10" strokeWidth={2.2} aria-hidden />
        </span>
        <h1 className="mt-5 font-display text-[44px] leading-[0.95] tracking-[-0.015em] text-balance">
          {item.blockedBy === "chain" ? "Transaction rejected" : "Transaction blocked"}
        </h1>
        <p className="mx-auto mt-4 max-w-[19rem] text-[18px] leading-snug text-ink text-balance">{sentence(item)}</p>
        <p className="mt-3 text-[13px] text-muted">
          {item.injectionSuspected && <span className="block">A web page tricked Lune into this.</span>}
          {formatDateTime(item.at)}
        </p>
      </motion.section>

      {item.explorerUrl && (
        <a href={item.explorerUrl} target="_blank" rel="noreferrer" className={buttonClass({ variant: "primary", size: "lg", block: true })}>
          View on Solana Explorer
          <ExternalLink className="size-5 shrink-0" aria-hidden />
        </a>
      )}
    </div>
  );
}
