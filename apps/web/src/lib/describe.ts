/**
 * Plain-language view models for contract objects — one place that decides how an approval or an
 * activity item is titled, so Home, Activity, Approve and chat all say the same thing.
 */
import type { ActivityItem, Approval, BalanceChange, Money, Rule } from "./api/types";
import { formatAmountsIn, formatEvery, formatMoney, shortAddress } from "./format";

/**
 * A swap reads from the user's side. `base` is the wallet's main token (the one the AI allowance is counted in):
 * trading it for X is buying X, trading X back into it is selling X, and any other pair is a plain swap
 * (also while the base isn't known yet).
 */
function swapSide(sold: Money, bought: Money, base?: string | null): "buy" | "sell" | "swap" {
  if (base && sold.token.mint === base) return "buy";
  if (base && bought.token.mint === base) return "sell";
  return "swap";
}

export const counterpartyName = (c: { name: string | null; address: string } | null) => (c ? (c.name ?? shortAddress(c.address)) : "Unknown");

export function approvalTitle(a: Approval, base?: string | null): string {
  const p = a.payload;
  switch (p.kind) {
    case "payment":
      return p.to.name ? `Pay ${p.to.name}` : "Send to a new address";
    case "swap":
      return { buy: `Buy ${p.buy.token.symbol}`, sell: `Sell ${p.sell.token.symbol}`, swap: `Swap ${p.sell.token.symbol} → ${p.buy.token.symbol}` }[swapSide(p.sell, p.buy, base)];
    case "add_contact_address":
      return `Save ${p.contactName}`;
    case "remove_contact_address":
      return `Remove ${p.contactName}`;
    case "create_rule":
      return `New rule: ${p.name}`;
    case "update_allowance":
      return "Change agent's daily limit";
    case "add_signer":
      return `Add ${p.label}`;
    case "remove_signer":
      return `Remove ${p.label ?? "device"}`;
  }
}

/** The headline amount for an approval, if it moves money. */
export function approvalAmount(a: Approval): Money | null {
  const p = a.payload;
  if (p.kind === "payment") return p.amount;
  if (p.kind === "swap") return p.sell;
  if (p.kind === "create_rule" && p.params.kind !== "brief") return p.params.kind === "recurring_pay" ? p.params.amount : p.params.spend;
  if (p.kind === "update_allowance") return { token: p.token, amount: p.periodLimit };
  return null;
}

export function ruleSummary(rule: Pick<Rule, "params">): string {
  const p = rule.params;
  if (p.kind === "dca") return `Buy ${formatMoney(p.spend)} of ${p.buy.symbol} ${formatEvery(p.everySeconds)}`;
  if (p.kind === "recurring_pay") return `Pay ${counterpartyName(p.to)} ${formatMoney(p.amount)} ${formatEvery(p.everySeconds)}`;
  if (p.kind === "brief") return `Brief me in the chat every day at ${p.at}`;
  return `${p.side === "buy" ? "Buy" : "Sell"} ${formatMoney(p.spend)} of ${p.token.symbol} when ${p.when} $${p.priceUsd}`;
}

export type ActivityTone = "out" | "in" | "swap" | "rule" | "blocked";

export interface ActivityView {
  tone: ActivityTone;
  title: string;
  subtitle: string;
  /** Deltas to show, in order of importance. */
  changes: BalanceChange[];
  /** Signed by the AI key (inside the allowance) vs. the owner. */
  byAi: boolean;
}

const neg = (m: Money): BalanceChange => ({ token: m.token, delta: `-${m.amount}` });
const pos = (m: Money): BalanceChange => ({ token: m.token, delta: m.amount });

export function describeActivity(item: ActivityItem, base?: string | null): ActivityView {
  const byAi = item.signer === "ai_agent";
  switch (item.type) {
    case "payment":
      return item.direction === "outgoing"
        ? { tone: "out", title: counterpartyName(item.counterparty), subtitle: [item.memo, byAi ? "sent by Lune" : "you approved"].filter(Boolean).join(" · "), changes: [neg(item.amount)], byAi }
        : { tone: "in", title: counterpartyName(item.counterparty), subtitle: item.memo ?? "Received", changes: [pos(item.amount)], byAi };
    case "swap":
      return {
        tone: "swap",
        title: {
          buy: `Bought ${formatMoney(item.bought)}`,
          sell: `Sold ${formatMoney(item.sold)}`,
          swap: `Swapped ${formatMoney(item.sold)} for ${formatMoney(item.bought)}`,
        }[swapSide(item.sold, item.bought, base)],
        subtitle: "Swap",
        changes: [pos(item.bought), neg(item.sold)],
        byAi,
      };
    case "rule_run":
      return { tone: "rule", title: formatAmountsIn(item.summary), subtitle: `Rule “${item.rule.name}”`, changes: [...item.changes].reverse(), byAi };
    case "blocked":
      return {
        tone: "blocked",
        title: item.reason === "limit_exceeded" ? "Over the daily limit" : item.reason === "destination_not_allowed" ? "Unknown recipient" : "Blocked transfer",
        subtitle: [item.amount && formatMoney(item.amount), item.blockedBy === "chain" ? "rejected on-chain" : "blocked by Lune"].filter(Boolean).join(" · "),
        changes: [],
        byAi,
      };
  }
}
