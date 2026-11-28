import type { WidgetOf } from "@lune/agent/client";
import type { BalanceChange, Simulation, Warning } from "@lune/core/contracts";
import { ArrowDown, ArrowDownLeft, ArrowUpRight, Info, OctagonX, ShieldAlert, TriangleAlert } from "lucide-react";
import { cn, formatDelta, formatQuantity, toNumber } from "./format";
import { Amount, Card } from "./primitives";

const WARNING = {
  danger: { Icon: OctagonX, box: "border-danger/40 bg-danger/10", icon: "text-danger" },
  warning: { Icon: TriangleAlert, box: "border-warn/35 bg-warn/10", icon: "text-warn" },
  info: { Icon: Info, box: "border-accent/25 bg-accent-soft/60", icon: "text-accent" },
} as const;
const RANK: Record<Warning["severity"], number> = { danger: 0, warning: 1, info: 2 };

/** Simulation warnings, manipulation first, then by severity. The message is the whole story: no extra title. */
function Warnings({ warnings }: { warnings: Warning[] }) {
  if (!warnings.length) return null;
  const sorted = [...warnings].sort(
    (a, b) => Number(b.code === "possible_manipulation") - Number(a.code === "possible_manipulation") || RANK[a.severity] - RANK[b.severity],
  );
  return (
    <ul aria-label="Warnings" className="space-y-2">
      {sorted.map((w) => {
        const tone = WARNING[w.severity];
        const Icon = w.code === "possible_manipulation" ? ShieldAlert : tone.Icon;
        return (
          <li key={w.code} className={cn("flex gap-2.5 rounded-xl border p-3 text-[14px] leading-snug", tone.box)}>
            <Icon className={cn("mt-0.5 size-4 shrink-0", tone.icon)} aria-hidden />
            {w.message}
          </li>
        );
      })}
    </ul>
  );
}

function BalanceChanges({ changes }: { changes: BalanceChange[] }) {
  if (!changes.length) return <p className="text-[14px] text-muted">No balance changes.</p>;
  return (
    <ul aria-label="Balance changes" className="space-y-1.5">
      {changes.map((change) => {
        const out = change.delta.startsWith("-");
        return (
          <li key={change.token.mint} className="flex items-center gap-2.5">
            <span aria-hidden className={cn("flex size-6 items-center justify-center rounded-full", out ? "bg-danger/12 text-danger" : "bg-ok/12 text-ok")}>
              {out ? <ArrowUpRight className="size-3.5" /> : <ArrowDownLeft className="size-3.5" />}
            </span>
            <span className="text-[14px] text-muted">{out ? "You send" : "You get"}</span>
            <span className={cn("ml-auto font-mono text-[14px] font-medium tabular-nums", out ? "text-ink" : "text-ok")}>{formatDelta(change)}</span>
          </li>
        );
      })}
    </ul>
  );
}

/** "The chain would reject this", in place of the balance changes when the simulation failed. */
function Outcome({ simulation }: { simulation: Simulation }) {
  if (simulation.ok) return <BalanceChanges changes={simulation.changes} />;
  return (
    <p className="flex items-center gap-2 text-[14px] font-medium text-danger">
      <OctagonX className="size-4 shrink-0" aria-hidden />
      Solana would reject this as it is
    </p>
  );
}

/** Explain before you sign: what the transaction would really do, from simulation. */
export function SimulationWidget({ widget: { title, simulation } }: { widget: WidgetOf<"simulation"> }) {
  return (
    <section aria-label={title} className="space-y-2.5">
      <Card>
        <p className="text-[15px] font-medium leading-snug">{title}</p>
        <div className="mt-3">
          <Outcome simulation={simulation} />
        </div>
      </Card>
      <Warnings warnings={simulation.warnings} />
    </section>
  );
}

function Leg({ label, money }: { label: string; money: WidgetOf<"swap_quote">["sell"] }) {
  return (
    <div className="flex items-baseline justify-between gap-3">
      <span className="text-[15px] text-muted">{label}</span>
      <Amount value={formatQuantity(toNumber(money.amount, money.token.decimals), money.token.symbol)} unit={money.token.symbol} />
    </div>
  );
}

/** A swap quote with its simulated outcome, before anything is signed. Lune's fee (part of what you pay) shows when the quote has one. */
export function SwapQuoteWidget({ widget: w }: { widget: WidgetOf<"swap_quote"> }) {
  return (
    <section aria-label="Swap quote" className="space-y-2.5">
      <Card>
        <div className="space-y-1.5">
          <Leg label="You pay" money={w.sell} />
          <ArrowDown className="ml-auto size-4 text-muted" aria-hidden />
          <Leg label="You get" money={w.buy} />
        </div>
        <dl className="mt-3.5 grid grid-cols-[auto_1fr] gap-x-4 gap-y-1 border-t border-line pt-3 text-[13px]">
          <dt className="text-muted">Route</dt>
          <dd className="truncate text-right font-mono">{w.route}</dd>
          <dt className="text-muted">Price impact</dt>
          <dd className="text-right font-mono tabular-nums">{w.priceImpactPct < 0.01 ? "< 0.01" : w.priceImpactPct.toFixed(2)}%</dd>
          {w.fee && (
            <>
              <dt className="text-muted">Lune fee</dt>
              <dd className="text-right font-mono tabular-nums">
                {formatQuantity(toNumber(w.fee.amount, w.fee.token.decimals), w.fee.token.symbol)} {w.fee.token.symbol}
                {w.feeBps !== undefined && <span className="text-muted"> · {w.feeBps / 100}%</span>}
              </dd>
            </>
          )}
        </dl>
        {!w.simulation.ok && (
          <div className="mt-3">
            <Outcome simulation={w.simulation} />
          </div>
        )}
      </Card>
      <Warnings warnings={w.simulation.warnings} />
    </section>
  );
}
