"use client";

import Link from "next/link";
import { motion } from "motion/react";
import type { LookalikeCheck } from "@/lib/api/types";
import { Notice } from "@/components/ui/notice";
import { AddressCompare } from "./address-compare";

/** Result of the address-poisoning check, right under the address field. */
export function LookalikeVerdict({
  check,
  confirmed,
  onConfirm,
}: {
  check: LookalikeCheck | undefined;
  confirmed: boolean;
  onConfirm: (next: boolean) => void;
}) {
  if (!check) return <p className="animate-shimmer px-1 text-[14px] text-muted">Checking against your contacts…</p>;

  const match = check.matches[0];
  const name = match?.contact?.name ?? "a saved address";

  if (check.verdict === "known")
    return (
      <Notice tone="ok" title={`Already saved as ${name}`}>
        {match?.contact && (
          <Link href={`/contacts/${match.contact.id}`} className="-my-2 inline-flex min-h-11 items-center font-medium text-accent">
            Open {name}
          </Link>
        )}
      </Notice>
    );

  if (check.verdict === "new")
    return (
      <Notice tone="info" title="First time you’re saving this address" />
    );

  return (
    <motion.div initial={{ opacity: 0, y: 6 }} animate={{ opacity: 1, y: 0 }} className="space-y-3">
      <Notice tone="danger" title={`This isn’t ${name}’s address`}>
        Scammers use lookalike addresses so you copy the wrong one.
      </Notice>
      {match && <AddressCompare pasted={check.address} saved={match.address} savedName={name} prefix={match.sharedPrefix} suffix={match.sharedSuffix} />}
      <label className="flex min-h-11 cursor-pointer items-start gap-3 rounded-xl border border-line bg-surface px-3.5 py-3">
        <input type="checkbox" checked={confirmed} onChange={(e) => onConfirm(e.target.checked)} className="mt-0.5 size-5 shrink-0 accent-danger" />
        <span className="text-[14px] leading-snug">
          I checked with {name} another way (call, in person) and this new address really is theirs.
        </span>
      </label>
    </motion.div>
  );
}
