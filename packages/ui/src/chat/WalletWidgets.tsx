import type { Portfolio, Rule, RuleParams } from "@lune/core/contracts";
import { Repeat } from "lucide-react";
import { cadence, formatMoney, formatPct, formatQuantity, formatUsd, shortAddress, toNumber } from "./format";
import { Card, Pill, type PillTone, stagger } from "./primitives";

export function PortfolioWidget({ portfolio: p }: { portfolio: Portfolio }) {
  return (
    <Card>
      <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
        <span className="font-display text-[36px] leading-none tracking-[-0.01em] tabular-nums">{formatUsd(p.totalUsd)}</span>
        {p.change24hPct !== null && <Pill tone={Math.round(p.change24hPct * 10) >= 0 ? "ok" : "danger"}>{formatPct(p.change24hPct)} today</Pill>}
      </div>
      <ul className="mt-3 divide-y divide-line border-t border-line">
        {p.holdings.map((h, i) => (
          <li key={h.token.mint} className="flex items-baseline justify-between gap-3 py-2.5 last:pb-0 motion-safe:animate-rise" style={stagger(i)}>
            <span className="min-w-0">
              <span className="text-[15px] font-medium">{h.token.symbol}</span>
              <span className="block font-mono text-[13px] text-muted tabular-nums">{formatQuantity(toNumber(h.amount, h.token.decimals), h.token.symbol)}</span>
            </span>
            <span className="text-right">
              <span className="block font-mono text-[15px] tabular-nums">{h.valueUsd === null ? "—" : formatUsd(h.valueUsd)}</span>
              {h.change24hPct !== null && h.change24hPct !== 0 && <span className="block font-mono text-[12px] text-muted tabular-nums">{formatPct(h.change24hPct)} 24h</span>}
            </span>
          </li>
        ))}
      </ul>
    </Card>
  );
}

function describeRule(params: RuleParams): string {
  switch (params.kind) {
    case "dca":
      return `Buys ${formatMoney(params.spend)} of ${params.buy.symbol} ${cadence(params.everySeconds)}`;
    case "price_trigger":
      return `${params.side === "buy" ? "Buys" : "Sells"} ${formatMoney(params.spend)} of ${params.token.symbol} once it goes ${params.when} ${formatUsd(params.priceUsd)}`;
    case "recurring_pay":
      return `Pays ${params.to.name ?? shortAddress(params.to.address)} ${formatMoney(params.amount)} ${cadence(params.everySeconds)}`;
    case "brief":
      return `Writes your brief in the chat every day at ${params.at}`;
  }
}

/** Status only where it tells you something: an active rule needs no pill. */
const STATUS: Record<Rule["status"], { tone: PillTone; label: string } | null> = {
  pending_approval: { tone: "warn", label: "Needs approval" },
  active: null,
  paused: { tone: "muted", label: "Paused" },
  ended: { tone: "muted", label: "Ended" },
};

export function RuleWidget({ rule }: { rule: Rule }) {
  const status = STATUS[rule.status];
  return (
    <Card className="flex items-center gap-3">
      <span className="inline-flex size-10 shrink-0 items-center justify-center rounded-full bg-accent-soft text-accent">
        <Repeat className="size-5" aria-hidden />
      </span>
      <div className="min-w-0 flex-1">
        <p className="text-[15px] font-medium leading-snug">{rule.name}</p>
        <p className="text-[14px] text-muted">{describeRule(rule.params)}</p>
      </div>
      {status && <Pill tone={status.tone}>{status.label}</Pill>}
    </Card>
  );
}
