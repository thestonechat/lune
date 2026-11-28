import { ArrowDownLeft, ArrowDownUp, ArrowUpRight, type LucideIcon } from "lucide-react";
import type { ComponentProps } from "react";
import { cn } from "../chat/format";
import { pressable } from "./primitives";

export type WalletAction = "send" | "swap" | "receive";

const ACTIONS: { action: WalletAction; label: string; Icon: LucideIcon }[] = [
  { action: "send", label: "Send", Icon: ArrowUpRight },
  { action: "swap", label: "Swap", Icon: ArrowDownUp },
  { action: "receive", label: "Receive", Icon: ArrowDownLeft },
];

/** One wide money button, icon and title inside (Home's Send · Swap · Receive, a token's Buy · Sell). */
export function ActionButton({ label, Icon, compact = false, ...props }: ComponentProps<"button"> & { label: string; Icon: LucideIcon; compact?: boolean }) {
  return (
    <button
      type="button"
      className={cn(
        "inline-flex min-w-0 items-center justify-center rounded-2xl bg-accent-soft font-medium text-ink transition-colors hover:bg-accent hover:text-bg disabled:pointer-events-none disabled:opacity-45 [&_svg]:text-accent hover:[&_svg]:text-bg",
        compact ? "h-11 gap-1.5 text-[13px]" : "h-[52px] gap-2 text-[15px]",
        pressable,
      )}
      {...props}
    >
      <Icon aria-hidden className={cn("shrink-0 transition-colors", compact ? "size-4" : "size-[18px]")} strokeWidth={2.25} />
      {label}
    </button>
  );
}

/**
 * Home's money actions as an even row of wide buttons, icon and title inside. `onAction` navigates (the apps route
 * differently); `onIntent` fires on hover/touch-start so a route can be prefetched before the tap lands.
 */
export function ActionRow({ onAction, onIntent, compact = false }: { onAction: (action: WalletAction) => void; onIntent?: (action: WalletAction) => void; compact?: boolean }) {
  return (
    <nav aria-label="Money" className={cn("grid w-full grid-cols-3", compact ? "gap-2" : "gap-2.5")}>
      {ACTIONS.map(({ action, label, Icon }) => (
        <ActionButton
          key={action}
          label={label}
          Icon={Icon}
          compact={compact}
          onClick={() => onAction(action)}
          onPointerEnter={() => onIntent?.(action)}
          onTouchStart={() => onIntent?.(action)}
        />
      ))}
    </nav>
  );
}
