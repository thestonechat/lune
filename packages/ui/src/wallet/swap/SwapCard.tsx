import { ChevronDown, Wallet } from "lucide-react";
import { type ReactNode, useRef } from "react";
import { cn, formatQuantity, toNumber } from "../../chat/format";
import { useDesktopAutoFocus } from "../../focus";
import { useTickNumber } from "../hooks";
import { pressable, Shimmer, TickUsd, TokenAvatar } from "../primitives";
import type { SwapToken } from "../types";

/** One side of the swap: what you pay (typed) or what you receive (quoted), with its token, dollar value and balance. */
export function SwapCard({
  label,
  token,
  onPickToken,
  usd,
  danger = false,
  enter,
  onMax,
  compact = false,
  children,
}: {
  label: string;
  token: SwapToken | null;
  onPickToken: () => void;
  /** Dollar value of the amount; null hides it. */
  usd: number | null;
  /** Not enough to pay: the card turns red and shakes once. */
  danger?: boolean;
  /** Entrance after a flip: the sides rise / drop into place. Change `key` on the card to replay. */
  enter?: "rise" | "drop";
  onMax?: () => void;
  compact?: boolean;
  children: ReactNode;
}) {
  const balance = token ? toNumber(token.amount, token.token.decimals) : null;
  return (
    <section
      aria-label={label}
      className={cn(
        "rounded-[20px] border bg-surface transition-colors duration-200",
        compact ? "px-3.5 py-3" : "px-4 pt-3.5 pb-4",
        danger ? "border-danger/55 motion-safe:animate-wallet-shake" : "border-line focus-within:border-accent-deep",
      )}
    >
      <div className={cn("flex items-center justify-between gap-3 text-muted", compact ? "text-[12px]" : "text-[13px]")}>
        <span>{label}</span>
        {token && balance !== null && (
          <span className="flex min-w-0 items-center gap-1.5 tabular-nums">
            <Wallet aria-label="Balance" className="size-3.5 shrink-0" />
            <span className={cn("truncate", danger && "text-danger")}>{formatQuantity(balance, token.token.symbol)}</span>
            {onMax && balance > 0 && (
              <button type="button" onClick={onMax} className={cn("rounded-md px-1.5 py-0.5 font-medium text-accent hover:bg-accent-soft", pressable)}>
                Max
              </button>
            )}
          </span>
        )}
      </div>
      <div className={cn("flex items-center gap-3", enter === "rise" && "motion-safe:animate-wallet-rise", enter === "drop" && "motion-safe:animate-wallet-drop", compact ? "mt-1.5" : "mt-2")}>
        <div className="min-w-0 flex-1">{children}</div>
        <TokenButton token={token} onClick={onPickToken} compact={compact} />
      </div>
      <p className={cn("mt-1 h-5 tabular-nums text-muted", compact ? "text-[12px]" : "text-[13px]")}><TickUsd value={usd} /></p>
    </section>
  );
}

function TokenButton({ token, onClick, compact }: { token: SwapToken | null; onClick: () => void; compact: boolean }) {
  if (!token) return <Shimmer className={cn("shrink-0 rounded-full", compact ? "h-9 w-24" : "h-10 w-28")} />;
  return (
    <button
      type="button"
      onClick={onClick}
      aria-label={`${token.token.symbol}, change token`}
      className={cn(
        "inline-flex shrink-0 items-center gap-2 rounded-full border border-line bg-surface-2 pr-2.5 pl-1.5 font-medium transition-colors hover:border-accent-deep",
        compact ? "h-9 text-[14px]" : "h-10 text-[15px]",
        pressable,
      )}
    >
      <TokenAvatar key={token.token.mint} logoUrl={token.token.iconUrl ?? null} symbol={token.token.symbol} size="sm" />
      <span className="max-w-[6.5rem] truncate">{token.token.symbol}</span>
      <ChevronDown aria-hidden className="size-4 text-muted" />
    </button>
  );
}

const amountSize = (length: number, compact: boolean) =>
  compact ? (length > 11 ? "text-[24px]" : length > 8 ? "text-[28px]" : "text-[34px]") : length > 11 ? "text-[30px]" : length > 8 ? "text-[36px]" : "text-[44px]";
const AMOUNT = "w-full bg-transparent font-display leading-none tracking-[-0.01em] tabular-nums outline-none";

/** The typed amount: a native decimal field (the phone's number pad), big and serif, shrinking as it grows. */
export function AmountInput({
  value,
  onChange,
  label,
  danger = false,
  autoFocus,
  compact = false,
}: {
  value: string;
  onChange: (text: string) => void;
  label: string;
  danger?: boolean;
  autoFocus?: boolean;
  compact?: boolean;
}) {
  const field = useRef<HTMLInputElement>(null);
  useDesktopAutoFocus(field, autoFocus);
  return (
    <input
      ref={field}
      value={value}
      onChange={(e) => onChange(e.target.value)}
      inputMode="decimal"
      autoComplete="off"
      autoCorrect="off"
      spellCheck={false}
      enterKeyHint="done"
      placeholder="0"
      aria-label={label}
      aria-invalid={danger || undefined}
      className={cn(AMOUNT, "h-12 placeholder:text-muted/50", amountSize(value.length, compact), danger ? "text-danger" : "text-ink")}
    />
  );
}

/** The quoted amount: read-only, a shimmer until the first price, then it ticks to each new quote. */
export function QuotedAmount({ amount, decimals, symbol, loading, stale, compact = false }: { amount: string | null; decimals: number; symbol: string; loading: boolean; stale: boolean; compact?: boolean }) {
  const value = useTickNumber(amount === null ? 0 : toNumber(amount, decimals));
  if (loading && amount === null) return <Shimmer className={cn("my-1.5 rounded-xl", compact ? "h-8 w-32" : "h-9 w-40")} />;
  const text = amount === null ? "0" : formatQuantity(value, symbol);
  return (
    <output className={cn(AMOUNT, "flex h-12 items-center truncate transition-opacity duration-300", amountSize(text.length, compact), amount === null ? "text-muted/50" : "text-ink", stale && "opacity-45")}>
      <span aria-hidden>{text}</span>
      {/* Screen readers get the settled number once, not every frame of the tick. */}
      <span aria-live="polite" className="sr-only">
        {amount === null || stale ? "" : `${formatQuantity(toNumber(amount, decimals), symbol)} ${symbol}`}
      </span>
    </output>
  );
}
