import type { Allowance } from "@/lib/api/types";
import { formatTime, toNumber } from "@/lib/format";
import { AmountDisplay } from "@/components/ui/amount";
import { Meter } from "@/components/ui/meter";

/** Today's allowance: the on-chain daily cap, what's used, when it resets. */
export function AllowanceOverview({ allowance: a }: { allowance: Allowance }) {
  const limit = toNumber(a.periodLimit, a.token);
  const spent = toNumber(a.spent, a.token);
  const left = toNumber(a.remaining, a.token);
  return (
    <section className="rounded-card border border-accent/20 bg-gradient-to-b from-accent-soft to-surface p-5">
      <div className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-1">
        <AmountDisplay value={String(limit)} unit={`${a.token.symbol} / day`} size="hero" />
        <span className="text-[13px] text-muted">{a.resetsAt ? `Resets ${formatTime(a.resetsAt)}` : "Resets daily"}</span>
      </div>
      <Meter value={spent} max={limit} label="Agent's daily limit used today" className="mt-5" />
      <div className="mt-2.5 flex justify-between gap-3 font-mono text-[13px] tabular-nums">
        <span className="text-muted">{spent.toFixed(2)} spent today</span>
        <span>{left.toFixed(2)} left</span>
      </div>
    </section>
  );
}
