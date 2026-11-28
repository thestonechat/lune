import type { Money } from "@lune/core/contracts";
import { ArrowDown, OctagonX, TriangleAlert } from "lucide-react";
import type { ReactNode } from "react";
import { cn, formatQuantity, formatUsd, toNumber } from "../../chat/format";
import { Card } from "../../chat/primitives";
import { baseUnitsToUsd } from "../amount";
import { useTickNumber } from "../hooks";
import { TokenAvatar } from "../primitives";
import type { SwapQuote, SwapToken } from "../types";
import { QuoteTerms } from "./QuoteDetails";

/**
 * The review sheet's body: both legs big, then the terms, then `children` (the app's signing control: Face ID on the
 * phone, the password in the extension). `refreshing` dims the numbers while a fresh quote replaces an expired one;
 * they tick to the new amounts when it lands.
 */
export function SwapReview({
  quote,
  tokens,
  refreshing = false,
  compact = false,
  children,
}: {
  quote: SwapQuote;
  tokens: SwapToken[] | undefined;
  refreshing?: boolean;
  compact?: boolean;
  children: ReactNode;
}) {
  const find = (money: Money) => tokens?.find((t) => t.token.mint === money.token.mint);
  return (
    <div className={cn("flex flex-col", compact ? "gap-3" : "gap-4")}>
      <div className={cn("relative flex flex-col gap-1 transition-opacity duration-300", refreshing && "opacity-50")}>
        <Leg label="You pay" money={quote.sell} token={find(quote.sell)} compact={compact} />
        <span aria-hidden className="absolute top-1/2 left-1/2 z-10 inline-flex size-8 -translate-1/2 items-center justify-center rounded-full border border-line bg-surface-2 text-muted ring-4 ring-surface">
          <ArrowDown className="size-4" />
        </span>
        <Leg label="You receive" money={quote.buy} token={find(quote.buy)} compact={compact} />
      </div>
      <div className={cn("rounded-2xl border border-line", compact ? "px-3 py-2.5 text-[12px]" : "px-3.5 py-3 text-[14px]")}>
        <QuoteTerms quote={quote} rate route={false} compact={compact} />
        <p className={cn("border-t border-line text-muted", compact ? "mt-2.5 pt-2 text-[11px]" : "mt-3 pt-2.5 text-[12px]")}>Refused if the price moves more than 1% before it lands.</p>
      </div>
      {children}
    </div>
  );
}

function Leg({ label, money, token, compact }: { label: string; money: Money; token: SwapToken | undefined; compact: boolean }) {
  const amount = toNumber(money.amount, money.token.decimals);
  const shown = useTickNumber(amount);
  const usd = baseUnitsToUsd(money.amount, money.token.decimals, token?.priceUsd ?? null);
  return (
    <div className={cn("flex items-center gap-3 rounded-2xl bg-surface-2", compact ? "px-3 py-2" : "px-4 py-3.5")}>
      <TokenAvatar logoUrl={money.token.iconUrl ?? token?.token.iconUrl ?? null} symbol={money.token.symbol} size={compact ? "sm" : "lg"} />
      <div className="min-w-0 flex-1">
        <p className={cn("text-muted", compact ? "text-[11px]" : "text-[12px]")}>{label}</p>
        <p className={cn("truncate font-display leading-tight tabular-nums", compact ? "text-[22px]" : "text-[28px]")}>
          {formatQuantity(shown, money.token.symbol)}
          <small className="ml-1.5 font-mono text-[12px] text-muted">{money.token.symbol}</small>
        </p>
      </div>
      {usd !== null && <span className={cn("shrink-0 text-muted tabular-nums", compact ? "text-[12px]" : "text-[13px]")}>{formatUsd(usd)}</span>}
    </div>
  );
}

/** Over the sign button after a renewal changed what arrives: the owner looks again before signing. */
export function PriceMoved() {
  return (
    <p role="status" className="flex items-center justify-center gap-1.5 text-[13px] text-warn">
      <TriangleAlert className="size-3.5 shrink-0" aria-hidden />
      The price moved. Check the new amounts.
    </p>
  );
}

/** A swap that was signed but did not land: the reason in plain words, in a card with a soft red glow. */
export function SwapFailure({ title = "Swap didn't go through", message, children }: { title?: string; message: string | null; children?: ReactNode }) {
  return (
    <Card glow="danger" role="alert" className="motion-safe:animate-wallet-rise">
      <p className="flex items-center gap-2 text-[15px] font-medium">
        <OctagonX aria-hidden className="size-4 shrink-0 text-danger" />
        {title}
      </p>
      <p className="mt-1 text-[14px] leading-snug text-muted text-pretty">{message ?? "Nothing moved. Try again in a moment."}</p>
      {children && <div className="mt-3">{children}</div>}
    </Card>
  );
}
