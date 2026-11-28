import { Check, ChevronDown } from "lucide-react";
import { cn, formatQuantity, formatUsd, toNumber } from "../../chat/format";
import { stagger } from "../../chat/primitives";
import { baseUnitsToUsd } from "../amount";
import { pressable, TokenAvatar } from "../primitives";
import type { SendToken } from "./draft";

/** "1,240.50 tUSD" — what the wallet holds of a token. */
export const formatHeld = ({ token, amount }: SendToken) => `${formatQuantity(toNumber(amount, token.decimals), token.symbol)} ${token.symbol}`;

/** The token being sent, as a chip; tapping it opens the token list (when there is more than one). */
export function TokenChip({ token, onClick, compact = false }: { token: SendToken; onClick?: () => void; compact?: boolean }) {
  return (
    <button
      type="button"
      onClick={onClick}
      disabled={!onClick}
      aria-label={onClick ? `Sending ${token.token.symbol}. Change token` : `Sending ${token.token.symbol}`}
      className={cn(
        "inline-flex items-center gap-2 rounded-full border border-line bg-surface-2 pr-3 pl-1 font-medium text-ink enabled:hover:border-accent-deep disabled:cursor-default",
        compact ? "h-9 text-[13px]" : "h-10 text-[15px]",
        onClick && pressable,
      )}
    >
      <TokenAvatar logoUrl={token.token.iconUrl ?? null} symbol={token.token.symbol} size="sm" />
      {token.token.symbol}
      {onClick && <ChevronDown aria-hidden className="size-4 text-muted" />}
    </button>
  );
}

/** Held tokens to send, for the app's token sheet: logo, name, balance and its dollar value. */
export function TokenList({ tokens, selected, onPick, compact = false }: { tokens: SendToken[]; selected: string | null; onPick: (token: SendToken) => void; compact?: boolean }) {
  return (
    <ul aria-label="Tokens" className="-mx-1.5">
      {tokens.map((t, i) => {
        const usd = baseUnitsToUsd(t.amount, t.token.decimals, t.priceUsd);
        const active = t.token.mint === selected;
        return (
          <li key={t.token.mint} className="motion-safe:animate-wallet-rise" style={stagger(i)}>
            <button
              type="button"
              onClick={() => onPick(t)}
              aria-current={active || undefined}
              className={cn("flex w-full items-center gap-3 rounded-2xl px-1.5 text-left transition-colors hover:bg-surface-2", compact ? "py-2" : "py-2.5", active && "bg-surface-2")}
            >
              <TokenAvatar logoUrl={t.token.iconUrl ?? null} symbol={t.token.symbol} size={compact ? "md" : "lg"} />
              <span className="min-w-0 flex-1">
                <span className={cn("block truncate font-medium", compact ? "text-[14px]" : "text-[16px]")}>{t.token.symbol}</span>
                <span className={cn("block truncate text-muted", compact ? "text-[12px]" : "text-[13px]")}>{t.token.name}</span>
              </span>
              <span className="text-right">
                <span className={cn("block font-mono tabular-nums", compact ? "text-[13px]" : "text-[14px]")}>{formatHeld(t)}</span>
                {usd !== null && <span className={cn("block text-muted tabular-nums", compact ? "text-[12px]" : "text-[13px]")}>{formatUsd(usd)}</span>}
              </span>
              {active && <Check aria-hidden className="size-4 shrink-0 text-accent" />}
            </button>
          </li>
        );
      })}
    </ul>
  );
}
