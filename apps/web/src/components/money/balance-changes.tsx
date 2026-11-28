import type { BalanceChange } from "@/lib/api/types";
import { formatDelta } from "@/lib/format";
import { cn } from "@/components/ui/cn";

/** Simulated / actual balance deltas. Sign + label + color, never color alone. */
export function BalanceChanges({ changes, className }: { changes: BalanceChange[]; className?: string }) {
  return (
    <ul className={cn("divide-y divide-line", className)}>
      {changes.map((c) => {
        const out = c.delta.startsWith("-");
        return (
          <li key={c.token.mint} className="flex items-baseline justify-between gap-3 py-2.5 first:pt-0 last:pb-0">
            <span className="text-[15px] text-muted">{out ? "You send" : "You receive"}</span>
            <span className={cn("font-mono text-[15px] font-medium tabular-nums", out ? "text-ink" : "text-ok")}>{formatDelta(c)}</span>
          </li>
        );
      })}
    </ul>
  );
}
