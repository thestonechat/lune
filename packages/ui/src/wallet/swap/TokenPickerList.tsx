import { Check, Search } from "lucide-react";
import { useMemo, useState } from "react";
import { cn, formatQuantity, formatUsd, toNumber } from "../../chat/format";
import { stagger } from "../../chat/primitives";
import { Shimmer, TokenAvatar } from "../primitives";
import type { SwapToken } from "../types";

/** Held tokens first (largest value on top), then the rest by symbol. */
function order(tokens: SwapToken[]) {
  const held = (t: SwapToken) => BigInt(t.amount) > 0n;
  return [...tokens].sort((a, b) => Number(held(b)) - Number(held(a)) || (b.valueUsd ?? 0) - (a.valueUsd ?? 0) || a.token.symbol.localeCompare(b.token.symbol));
}

const matches = (t: SwapToken, q: string) =>
  t.token.symbol.toLowerCase().includes(q) || t.token.name.toLowerCase().includes(q) || t.token.mint.toLowerCase().startsWith(q);

/** The token sheet's body: search by symbol, name or mint, then one row per token with what the wallet holds of it. */
export function TokenPickerList({
  tokens,
  selectedMint,
  onPick,
  compact = false,
}: {
  tokens: SwapToken[] | undefined;
  selectedMint: string | null;
  onPick: (mint: string) => void;
  compact?: boolean;
}) {
  const [query, setQuery] = useState("");
  const q = query.trim().toLowerCase();
  const rows = useMemo(() => order(tokens ?? []).filter((t) => !q || matches(t, q)), [tokens, q]);

  return (
    <div className="flex flex-col gap-3">
      <label className={cn("flex items-center gap-2.5 rounded-xl border border-line bg-surface-2 px-3.5 transition-colors focus-within:border-accent", compact ? "h-10" : "h-12")}>
        <Search aria-hidden className="size-4 shrink-0 text-muted" />
        <input
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder="Search name or address"
          aria-label="Search tokens"
          autoComplete="off"
          spellCheck={false}
          className={cn("h-full min-w-0 flex-1 bg-transparent text-ink outline-none placeholder:text-muted/70", compact ? "text-[14px]" : "text-[16px]")}
        />
      </label>

      {!tokens ? (
        <div aria-hidden className="space-y-2">
          {[0, 1, 2].map((i) => (
            <Shimmer key={i} className="h-14 w-full rounded-2xl" />
          ))}
        </div>
      ) : rows.length === 0 ? (
        <p className="py-8 text-center text-[14px] text-muted">No tokens match “{query.trim()}”</p>
      ) : (
        <ul aria-label="Tokens" className="-mx-2">
          {rows.map((t, i) => (
            <li key={t.token.mint} className="motion-safe:animate-rise" style={stagger(i)}>
              <TokenRow token={t} selected={t.token.mint === selectedMint} onPick={() => onPick(t.token.mint)} compact={compact} />
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

function TokenRow({ token: t, selected, onPick, compact }: { token: SwapToken; selected: boolean; onPick: () => void; compact: boolean }) {
  const amount = toNumber(t.amount, t.token.decimals);
  return (
    <button
      type="button"
      onClick={onPick}
      aria-current={selected || undefined}
      className={cn(
        "flex w-full items-center gap-3 rounded-2xl px-2 text-left transition-[background-color,transform] duration-150 hover:bg-surface-2 active:scale-[0.98] motion-reduce:active:scale-100",
        compact ? "py-2" : "py-2.5",
        selected && "bg-accent-soft/60",
      )}
    >
      <TokenAvatar logoUrl={t.token.iconUrl ?? null} symbol={t.token.symbol} size={compact ? "md" : "lg"} />
      <span className="min-w-0 flex-1">
        <span className={cn("block truncate font-medium", compact ? "text-[14px]" : "text-[15px]")}>{t.token.name}</span>
        <span className={cn("block truncate font-mono text-muted", compact ? "text-[11px]" : "text-[12px]")}>{t.token.symbol}</span>
      </span>
      <span className="shrink-0 text-right tabular-nums">
        <span className={cn("block", compact ? "text-[14px]" : "text-[15px]", amount === 0 && "text-muted")}>{formatQuantity(amount, t.token.symbol)}</span>
        {t.valueUsd !== null && amount > 0 && <span className={cn("block text-muted", compact ? "text-[11px]" : "text-[12px]")}>{formatUsd(t.valueUsd)}</span>}
      </span>
      <Check aria-hidden className={cn("size-4 shrink-0 text-accent transition-opacity", selected ? "opacity-100" : "opacity-0")} />
    </button>
  );
}
