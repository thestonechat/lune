import type { Counterparty } from "@lune/core/contracts";
import { cn, formatQuantity, formatUsd, shortAddress, toNumber } from "../../chat/format";
import { baseUnitsToUsd } from "../amount";
import { pressable } from "../primitives";
import { AmountDisplay } from "./AmountDisplay";
import { assessAmount, type SendDraft, type SendToken } from "./draft";
import { TokenChip } from "./TokenChip";

interface AmountPanelProps {
  draft: SendDraft;
  token: SendToken;
  recipient: Counterparty;
  onToggleUnit: () => void;
  onMax: () => void;
  /** Opens the app's token sheet; omit when the wallet holds one token. */
  onPickToken?: () => void;
  /** Extension: type into the amount itself. */
  editable?: { onType: (text: string) => void; onEnter: () => void };
  compact?: boolean;
}

/**
 * The amount step above the keypad / Continue: who it goes to, the big amount with its USD ⇄ token chip, then the token
 * chip with the balance and Max.
 */
export function AmountPanel({ draft, token, recipient, onToggleUnit, onMax, onPickToken, editable, compact = false }: AmountPanelProps) {
  const { amount, insufficient } = assessAmount(draft, token);
  const { decimals, symbol } = token.token;
  const usd = baseUnitsToUsd(amount ?? 0n, decimals, token.priceUsd);
  const converted = usd === null ? null : draft.unit === "token" ? formatUsd(usd) : `${formatQuantity(toNumber((amount ?? 0n).toString(), decimals), symbol)} ${symbol}`;

  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <p className={cn("flex items-center justify-center gap-1.5 text-muted", compact ? "text-[13px]" : "text-[15px]")}>
        To
        <span className="max-w-[60%] truncate font-medium text-ink">{recipient.name ?? <span className="font-mono">{shortAddress(recipient.address)}</span>}</span>
        {recipient.name && <span className="font-mono text-[0.85em]">{shortAddress(recipient.address)}</span>}
      </p>

      <div className={cn("flex flex-1 items-center justify-center", compact ? "py-4" : "py-6")}>
        <AmountDisplay
          entry={draft.entry}
          unit={draft.unit}
          symbol={symbol}
          converted={converted}
          onToggleUnit={onToggleUnit}
          insufficient={insufficient}
          compact={compact}
          editable={editable && { ...editable, label: `Amount in ${draft.unit === "usd" ? "dollars" : symbol}` }}
        />
      </div>

      <div className="flex items-center justify-between gap-3">
        <TokenChip token={token} onClick={onPickToken} compact={compact} />
        <div className="flex min-w-0 items-center gap-2">
          <span className={cn("truncate text-right font-mono tabular-nums transition-colors", insufficient ? "text-danger" : "text-muted", compact ? "text-[12px]" : "text-[13px]")}>
            {formatQuantity(toNumber(token.amount, decimals), symbol)} available
          </span>
          <button
            type="button"
            onClick={onMax}
            disabled={token.amount === "0"}
            className={cn("shrink-0 rounded-full bg-accent-soft font-medium text-accent hover:text-accent-strong disabled:opacity-45", compact ? "h-7 px-2.5 text-[12px]" : "h-8 px-3 text-[13px]", pressable)}
          >
            Max
          </button>
        </div>
      </div>
    </div>
  );
}
