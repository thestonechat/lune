import { cn } from "../../chat/format";
import { baseUnitsToUsd } from "../amount";
import { WalletButton } from "../primitives";
import type { SwapQuote } from "../types";
import { FlipButton } from "./FlipButton";
import { CountdownRing, QuoteDetails } from "./QuoteDetails";
import { AmountInput, QuotedAmount, SwapCard } from "./SwapCard";
import type { SwapDraft, SwapSide } from "./useSwapDraft";

/** The live quote as the form sees it; each app fills it from its own query. */
export interface QuoteView {
  /** The quote on screen (possibly for the previous amount while the next one loads: `stale`). */
  data: SwapQuote | undefined;
  /** Asking for the current amount's first quote. */
  loading: boolean;
  /** Re-pricing the quote on screen in the background (it stays usable, its numbers tick to the new one). */
  refreshing: boolean;
  stale: boolean;
  /** Pricing failed for good or kept failing: one plain sentence why. null while quotes work. */
  error: string | null;
  secondsLeft: number | null;
  totalSeconds: number;
  refresh: () => void;
}

/** What the main button says and whether it can be pressed, in order of what the user should fix first. */
export function swapAction(draft: SwapDraft, quote: QuoteView): { label: string; ready: boolean } {
  if (!draft.sell || !draft.buy) return { label: "Review swap", ready: false };
  if (!draft.request) return { label: "Enter an amount", ready: false };
  if (draft.insufficient) return { label: `Not enough ${draft.sell.token.symbol}`, ready: false };
  return { label: "Review swap", ready: !!quote.data && !quote.stale && !quote.loading && !quote.error };
}

const usdOf = (amount: string | null, decimals: number, price: number | null) => (amount === null ? null : baseUnitsToUsd(amount, decimals, price));

/**
 * The whole swap form: pay card, flip, receive card, the live rate with its refresh ring and details, and the main
 * button. Controlled: the app owns the draft (`useSwapDraft`), the quote query and what Review does.
 */
export function SwapForm({
  draft,
  quote,
  onPickToken,
  onReview,
  reviewing = false,
  compact = false,
}: {
  draft: SwapDraft;
  quote: QuoteView;
  onPickToken: (side: SwapSide) => void;
  onReview: () => void;
  /** Review was tapped and the approval is being made. */
  reviewing?: boolean;
  compact?: boolean;
}) {
  const { sell, buy } = draft;
  // The quote on screen belongs to this pair (a pair change hides the old pair's rate until the new one prices).
  const shown = draft.request && quote.data?.sell.token.mint === sell?.token.mint && quote.data?.buy.token.mint === buy?.token.mint ? quote.data : undefined;
  const bought = shown && buy && shown.buy.token.mint === buy.token.mint ? shown.buy.amount : null;
  const action = swapAction(draft, quote);
  const turn = draft.flips > 0 ? draft.flips : undefined;

  return (
    <div className="flex flex-col">
      <SwapCard
        key={`sell-${turn}`}
        label="You pay"
        token={sell}
        onPickToken={() => onPickToken("sell")}
        usd={sell && draft.sellAmount !== null ? usdOf(draft.sellAmount.toString(), sell.token.decimals, sell.priceUsd) : null}
        danger={draft.insufficient}
        enter={turn ? "rise" : undefined}
        onMax={draft.max}
        compact={compact}
      >
        <AmountInput value={draft.entry} onChange={draft.setEntry} label="Amount to pay" danger={draft.insufficient} autoFocus={!compact} compact={compact} />
      </SwapCard>

      <FlipButton turns={draft.flips} onFlip={() => draft.flip(quote.stale ? null : shown?.buy)} disabled={!sell || !buy} compact={compact} />

      <SwapCard key={`buy-${turn}`} label="You receive" token={buy} onPickToken={() => onPickToken("buy")} usd={buy ? usdOf(bought, buy.token.decimals, buy.priceUsd) : null} enter={turn ? "drop" : undefined} compact={compact}>
        <QuotedAmount amount={bought} decimals={buy?.token.decimals ?? 0} symbol={buy?.token.symbol ?? ""} loading={quote.loading && !!draft.request} stale={quote.stale} compact={compact} />
      </SwapCard>

      <div className={cn("min-h-12", compact ? "mt-2" : "mt-3")}>
        {draft.request && (
          <QuoteDetails
            quote={shown}
            loading={quote.loading}
            missing={draft.insufficient ? null : quote.error}
            compact={compact}
            ring={<CountdownRing secondsLeft={quote.secondsLeft} totalSeconds={quote.totalSeconds} refreshing={quote.loading || quote.refreshing || quote.stale} onRefresh={quote.refresh} />}
          />
        )}
      </div>

      <WalletButton
        block
        size={compact ? "md" : "lg"}
        variant={action.ready ? "primary" : "secondary"}
        disabled={!action.ready || reviewing}
        onClick={onReview}
        className={cn("mt-auto", compact ? "mt-3" : "mt-5", draft.insufficient && "text-danger")}
      >
        {reviewing ? "Getting your swap ready…" : action.label}
      </WalletButton>
    </div>
  );
}
