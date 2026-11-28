import { useId, type ComponentProps, type ReactNode } from "react";
import { cn, formatUsd } from "../chat/format";
import { TokenIcon } from "../chat/TokenLogo";
import { useTickNumber } from "./hooks";

/** Tap feedback for anything pressable: a quick scale-down (transform only). */
export const pressable = "transition-transform duration-150 ease-out active:scale-[0.96] motion-reduce:active:scale-100";

const BUTTON = {
  primary: "bg-ink text-bg hover:opacity-90",
  accent: "bg-accent text-bg hover:bg-accent-strong",
  secondary: "border border-line bg-surface-2 text-ink hover:border-accent-deep",
  ghost: "text-accent hover:bg-accent-soft",
} as const;
const BUTTON_SIZE = { sm: "h-9 gap-1.5 rounded-xl px-3 text-[13px]", md: "h-11 gap-2 rounded-[14px] px-4 text-[15px]", lg: "h-14 gap-2.5 rounded-2xl px-6 text-base" } as const;

export function WalletButton({
  variant = "primary",
  size = "lg",
  block,
  className,
  type = "button",
  ...props
}: ComponentProps<"button"> & { variant?: keyof typeof BUTTON; size?: keyof typeof BUTTON_SIZE; block?: boolean }) {
  return (
    <button
      type={type}
      className={cn(
        "inline-flex select-none items-center justify-center font-medium whitespace-nowrap transition-[opacity,background-color,border-color,transform] duration-150 active:scale-[0.98] disabled:opacity-45 disabled:active:scale-100 [&_svg]:size-[1.1em]",
        BUTTON[variant],
        BUTTON_SIZE[size],
        block && "w-full",
        className,
      )}
      {...props}
    />
  );
}

const AVATAR = { sm: "[&>*]:size-7", md: "[&>*]:size-9", lg: "[&>*]:size-11 [&>*]:text-[15px]" } as const;

/** Token logo (initial as fallback) at the wallet's sizes. */
export function TokenAvatar({ logoUrl, symbol, size = "md" }: { logoUrl: string | null; symbol: string; size?: keyof typeof AVATAR }) {
  return (
    <span className={cn("inline-flex shrink-0", AVATAR[size])}>
      <TokenIcon src={logoUrl} symbol={symbol} />
    </span>
  );
}

/** Loading placeholder: a soft light sweeps across (transform only). */
export function Shimmer({ className }: { className?: string }) {
  return (
    <span aria-hidden className={cn("relative block overflow-hidden rounded-lg bg-surface-2", className)}>
      <span className="absolute inset-0 animate-wallet-sweep bg-[linear-gradient(90deg,transparent,color-mix(in_oklab,var(--color-line)_70%,transparent),transparent)]" />
    </span>
  );
}

/** A transient confirmation pill at the bottom of the screen. Change `id` to show it again. */
export function Toast({ id, children }: { id: number; children: ReactNode }) {
  if (!id) return null;
  return (
    <div role="status" className="pointer-events-none fixed inset-x-0 bottom-[max(env(safe-area-inset-bottom),24px)] z-[70] flex justify-center px-4">
      <span key={id} className="inline-flex h-10 animate-wallet-toast items-center gap-2 rounded-full border border-line bg-surface-2 px-4 text-[14px] font-medium shadow-[0_12px_32px_-12px_rgb(0_0_0/0.5)] [&_svg]:size-4 [&_svg]:text-ok">
        {children}
      </span>
    </div>
  );
}

/** A USD amount that ticks toward its new value; nothing at all without a finite one (no price, no "$NaN"). */
export function TickUsd({ value, className }: { value: number | null; className?: string }) {
  const usd = value !== null && Number.isFinite(value) ? value : null;
  const shown = useTickNumber(usd ?? 0);
  return usd === null ? null : <span className={cn("tabular-nums", className)}>{formatUsd(shown)}</span>;
}

/** The Orbit mark (design/icons/lune-orbit-mark.svg) in currentColor. */
export function LuneMark({ className }: { className?: string }) {
  const clip = useId();
  return (
    <svg viewBox="0 0 100 100" className={className} aria-hidden>
      <clipPath id={clip}>
        <rect x="0" y="50" width="100" height="50" />
      </clipPath>
      <g transform="rotate(-22 50 50)">
        <ellipse cx="50" cy="50" rx="36" ry="13" fill="none" stroke="currentColor" strokeWidth="3" opacity=".55" />
      </g>
      <circle cx="50" cy="50" r="17" fill="currentColor" />
      <g transform="rotate(-22 50 50)">
        <ellipse cx="50" cy="50" rx="36" ry="13" fill="none" stroke="currentColor" strokeWidth="3" clipPath={`url(#${clip})`} />
        <circle cx="84" cy="55" r="5" fill="currentColor" />
      </g>
    </svg>
  );
}
