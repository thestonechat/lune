import type { Money } from "@lune/core/contracts";
import { formatQuantity, toNumber } from "../../chat/format";
import type { SwapQuote } from "../types";
import { MAIN_SYMBOL } from "./useSwapDraft";

const value = (money: Money) => toNumber(money.amount, money.token.decimals);

/** Small rates keep three significant digits (0.00536, never exponent notation), the rest the token's usual places. */
export const formatRate = (rate: number, symbol: string) =>
  rate > 0 && rate < 0.01 ? rate.toLocaleString("en-US", { maximumSignificantDigits: 3 }) : formatQuantity(rate, symbol);

/**
 * The market rate behind a quote (before Lune's fee, which is shown on its own line), priced per one of the token that
 * is not the dollar ("1 SOL ≈ 186.40 tUSD"); `inverted` flips it.
 */
export function quoteRate(quote: SwapQuote, inverted: boolean) {
  const sold = value(quote.sell) - (quote.fee.token.mint === quote.sell.token.mint ? value(quote.fee) : 0);
  const bought = value(quote.buy);
  const perSell = sold > 0 ? bought / sold : 0;
  const sellIsBase = quote.buy.token.symbol === MAIN_SYMBOL;
  const base = sellIsBase !== inverted ? quote.sell.token : quote.buy.token;
  const counter = base === quote.sell.token ? quote.buy.token : quote.sell.token;
  const rate = base === quote.sell.token ? perSell : perSell > 0 ? 1 / perSell : 0;
  return { base, counter, rate };
}

export type ImpactTone = "ok" | "warn" | "danger";
export const impactTone = (pct: number): ImpactTone => (pct >= 3 ? "danger" : pct >= 1 ? "warn" : "ok");
export const formatImpact = (pct: number) => (pct < 0.01 ? "< 0.01%" : `${pct.toFixed(2)}%`);
export const formatBps = (bps: number) => `${(bps / 100).toLocaleString("en-US", { maximumFractionDigits: 2 })}%`;

/** A fresh quote pays out more than 0.5% differently from the one the owner was looking at. */
export function movedMeaningfully(seen: SwapQuote, next: SwapQuote) {
  const before = Number(seen.buy.amount);
  return before > 0 && Math.abs(Number(next.buy.amount) - before) / before > 0.005;
}
