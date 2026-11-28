"use client";

import type { Allowance } from "@lune/core/contracts";
import { cn, formatTime, toNumber } from "./format";
import { Amount, Card, Meter } from "./primitives";
import { useTickUp } from "./useTickUp";

/** The agent's daily limit: what's left today, how much is used, when it resets. Home, chat and the extension share it. */
export function AllowanceCard({ allowance: a, className }: { allowance: Allowance; className?: string }) {
  const limit = toNumber(a.periodLimit, a.token.decimals);
  const spent = toNumber(a.spent, a.token.decimals);
  const left = useTickUp(toNumber(a.remaining, a.token.decimals));
  return (
    <Card className={cn("p-5", className)}>
      <div className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-1">
        <h3 className="text-[15px] font-medium">Agent&apos;s daily limit</h3>
        {a.resetsAt && <span className="shrink-0 text-[13px] text-muted tabular-nums">Resets {formatTime(a.resetsAt)}</span>}
      </div>
      <div className="mt-3 flex flex-wrap items-baseline justify-between gap-x-3 gap-y-1">
        <Amount value={left.toFixed(2)} unit={`${a.token.symbol} left today`} className="min-w-0" />
        <span className="font-mono text-[12px] text-muted tabular-nums">
          {spent.toFixed(2)} of {limit} used
        </span>
      </div>
      <Meter value={spent} max={limit} label="Agent's daily limit used today" className="mt-3" />
    </Card>
  );
}
