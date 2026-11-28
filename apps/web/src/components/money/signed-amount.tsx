import { formatQuantity } from "@lune/ui/wallet";
import type { BalanceChange } from "@/lib/api/types";
import { toNumber } from "@/lib/format";
import { AmountDisplay } from "@/components/ui/amount";
import { cn } from "@/components/ui/cn";

type Size = "hero" | "xl" | "lg" | "md" | "sm";

/** A balance delta as a serif amount with a real sign (+ / −); incoming tinted ok. `signed={false}` drops the sign. */
export function SignedAmount({ change, size = "xl", signed = true, className }: { change: BalanceChange; size?: Size; signed?: boolean; className?: string }) {
  const value = toNumber(change.delta, change.token);
  const text = formatQuantity(Math.abs(value), change.token.symbol);
  const sign = !signed || value === 0 ? undefined : value > 0 ? "+" : "−";
  return <AmountDisplay value={text} unit={change.token.symbol} size={size} sign={sign} className={cn(signed && value > 0 && "text-ok", className)} />;
}
