import { formatMoney, formatQuantity, toNumber } from "../../chat/format";
import { baseUnitsToUsd } from "../amount";
import { HeroToken, SuccessHero, SuccessView } from "../SuccessView";
import type { SwapQuote, SwapToken } from "../types";

/** The end of a swap: the sold token flows into the bought one, which arrives as the star with what it cost underneath. */
export function SwapSuccess({
  quote: { sell, buy, fee },
  tokens,
  explorerUrl,
  onDone,
  compact = false,
}: {
  quote: Pick<SwapQuote, "sell" | "buy" | "fee">;
  tokens: SwapToken[] | undefined;
  explorerUrl: string | null;
  onDone: () => void;
  compact?: boolean;
}) {
  const held = (token: SwapToken["token"]) => tokens?.find((t) => t.token.mint === token.mint);
  const mark = (token: SwapToken["token"]) => <HeroToken symbol={token.symbol} logoUrl={token.iconUrl ?? held(token)?.token.iconUrl ?? null} />;
  const feeShown = formatQuantity(toNumber(fee.amount, fee.token.decimals), fee.token.symbol);
  return (
    <SuccessView
      hero={<SuccessHero from={mark(sell.token)} to={mark(buy.token)} compact={compact} />}
      title="Swapped"
      amount={buy}
      signed
      usd={baseUnitsToUsd(buy.amount, buy.token.decimals, held(buy.token)?.priceUsd ?? null)}
      line={`Paid ${formatMoney(sell)} · Lune fee ${feeShown}`}
      explorerUrl={explorerUrl}
      onDone={onDone}
      compact={compact}
    />
  );
}
