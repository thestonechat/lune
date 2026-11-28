import type { Money } from "@lune/core/contracts";
import { useCallback, useMemo, useState } from "react";
import { baseUnitsToEntry, cleanAmount, toBaseUnits } from "../amount";
import type { SwapQuoteRequest, SwapToken } from "../types";

export type SwapSide = "sell" | "buy";

/** The wallet's dollar token: the default side to pay with. */
export const MAIN_SYMBOL = "tUSD";
const isMain = (t: SwapToken) => t.token.symbol === MAIN_SYMBOL;

/** A pair to open the form on (a token screen's Buy / Sell); a mint the list doesn't have falls back to the default. */
export interface SwapPair {
  sell?: string | null;
  buy?: string | null;
}

/** The `initial` pair, else pay the dollar token and receive SOL ("tSOL", its test mirror; else the first other token). */
function defaults(tokens: SwapToken[], initial: SwapPair | undefined) {
  const named = (mint: string | null | undefined) => (mint ? tokens.find((t) => t.token.mint === mint) : undefined);
  const sell = named(initial?.sell) ?? tokens.find(isMain) ?? tokens[0];
  const asked = named(initial?.buy);
  const buy = (asked !== sell ? asked : undefined) ?? tokens.find((t) => t !== sell && /^t?SOL$/.test(t.token.symbol)) ?? tokens.find((t) => t !== sell);
  return { sell: sell?.token.mint ?? null, buy: buy?.token.mint ?? null };
}

/**
 * The swap form's own state, no server calls: which token on each side, what was typed, and the quote request it
 * makes. Tokens resolve against the latest list, so balances stay fresh while the form is open.
 */
export function useSwapDraft(tokens: SwapToken[] | undefined, initial?: SwapPair) {
  const [chosen, setChosen] = useState<{ sell: string | null; buy: string | null } | null>(null);
  const [typed, setRawEntry] = useState("");
  const [flips, setFlips] = useState(0);

  const list = useMemo(() => tokens ?? [], [tokens]);
  const mints = chosen ?? defaults(list, initial);
  const sell = list.find((t) => t.token.mint === mints.sell) ?? null;
  const buy = list.find((t) => t.token.mint === mints.buy) ?? null;

  // Typed before the tokens arrived = cleaned without knowing the decimals: fit it to the token now.
  const entry = sell ? cleanAmount(typed, sell.token.decimals) : typed;
  const sellAmount = sell ? toBaseUnits(entry, sell.token.decimals) : null;
  const insufficient = !!sell && sellAmount !== null && sellAmount > BigInt(sell.amount);

  const amount = sellAmount && sellAmount > 0n ? sellAmount.toString() : null;
  const [inputMint, outputMint] = [sell?.token.mint, buy?.token.mint];
  // Keyed by value, so a refetched token list doesn't look like a new request (and restart the debounce).
  const request = useMemo<SwapQuoteRequest | null>(
    () => (inputMint && outputMint && amount ? { inputMint, outputMint, amount } : null),
    [inputMint, outputMint, amount],
  );

  const setEntry = useCallback((text: string) => setRawEntry(cleanAmount(text, sell?.token.decimals ?? 9)), [sell]);

  /** Trade places. The quoted amount becomes what you pay, so the numbers stay about the same size. */
  const flip = useCallback(
    (quoted?: Money | null) => {
      setChosen({ sell: mints.buy, buy: mints.sell });
      setRawEntry(quoted && quoted.token.mint === mints.buy ? cleanAmount(baseUnitsToEntry(BigInt(quoted.amount), quoted.token.decimals), Math.min(quoted.token.decimals, 6)) : "");
      setFlips((n) => n + 1);
    },
    [mints.buy, mints.sell],
  );

  /** Choose a token for one side (any pair). Picking the other side's token flips the pair instead. */
  const pick = useCallback(
    (side: SwapSide, mint: string, quoted?: Money | null) => {
      const other = side === "sell" ? mints.buy : mints.sell;
      if (mint === other) return flip(quoted);
      if (mint === mints[side]) return;
      setChosen(side === "sell" ? { sell: mint, buy: mints.buy } : { sell: mints.sell, buy: mint });
      if (side === "sell") setRawEntry("");
    },
    [flip, mints],
  );

  const max = useCallback(() => sell && setRawEntry(baseUnitsToEntry(BigInt(sell.amount), sell.token.decimals)), [sell]);

  /** Back to an empty amount (the pair stays). */
  const clear = useCallback(() => setRawEntry(""), []);

  /** A fresh form: empty amount, and the pair back to `initial` / the default. */
  const reset = useCallback(() => {
    setChosen(null);
    setRawEntry("");
  }, []);

  return { sell, buy, entry, setEntry, sellAmount, insufficient, request, flip, pick, max, clear, reset, flips };
}

export type SwapDraft = ReturnType<typeof useSwapDraft>;
