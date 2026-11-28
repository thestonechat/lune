import type { Holding } from "@lune/core/contracts";
import type { SwapPair } from "../swap/useSwapDraft";
import { MAIN_SYMBOL } from "../swap/useSwapDraft";

const held = (h: Holding) => BigInt(h.amount) > 0n;
const mainOf = (holdings: readonly Holding[]) => holdings.find((h) => h.token.symbol === MAIN_SYMBOL)?.token.mint ?? null;

/** The biggest other token the wallet holds, by value. */
function largestOther(holdings: readonly Holding[], mint: string): string | null {
  const others = holdings.filter((h) => h.token.mint !== mint && held(h));
  return others.toSorted((a, b) => (b.valueUsd ?? 0) - (a.valueUsd ?? 0))[0]?.token.mint ?? null;
}

/**
 * Buy a token: pay with the biggest other holding (the dollar token when there is none). Any held token can be picked
 * instead. null = nothing else to pay with.
 */
export function buyPair(holdings: readonly Holding[], mint: string): SwapPair | null {
  const main = mainOf(holdings);
  const sell = largestOther(holdings, mint) ?? (main !== mint ? main : null);
  return sell ? { sell, buy: mint } : null;
}

/** Sell a token for the dollar token; selling the dollar token itself buys the biggest other holding. */
export function sellPair(holdings: readonly Holding[], mint: string): SwapPair {
  const main = mainOf(holdings);
  return { sell: mint, buy: main !== mint ? main : largestOther(holdings, mint) };
}
