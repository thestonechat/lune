"use client";

import { ScanFace } from "lucide-react";
import { usePendingApprovals } from "@/hooks/use-approvals";
import { approvalAmount, approvalTitle } from "@/lib/describe";
import { formatMoney } from "@/lib/format";
import { pressWide } from "@/components/ui/motion";
import { PrefetchLink } from "@/components/ui/prefetch-link";
import { useBaseMint } from "@/hooks/use-allowance";

export function PendingApprovals() {
  const { data } = usePendingApprovals();
  const base = useBaseMint();
  if (!data?.length) return null;
  return (
    <section aria-label="Waiting for your approval" className="space-y-2">
      {data.map((a) => {
        const amount = approvalAmount(a);
        return (
          <PrefetchLink
            key={a.id}
            href={`/approve/${a.id}`}
            className={`flex min-h-16 items-center gap-3 rounded-card border border-warn/35 bg-warn/10 p-4 transition-[background-color,transform] duration-150 hover:bg-warn/15 ${pressWide}`}
          >
            <span className="inline-flex size-10 shrink-0 items-center justify-center rounded-full bg-warn/20 text-warn">
              <ScanFace className="size-5" aria-hidden />
            </span>
            <span className="min-w-0 flex-1">
              <span className="block truncate text-[15px] font-medium">
                {approvalTitle(a, base)}
                {amount && ` · ${formatMoney(amount)}`}
              </span>
              <span className="block text-[13px] text-warn">Needs your Face ID</span>
            </span>
            <span className="text-[14px] font-medium text-warn">Review</span>
          </PrefetchLink>
        );
      })}
    </section>
  );
}
