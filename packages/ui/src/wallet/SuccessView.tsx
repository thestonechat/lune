import type { Money } from "@lune/core/contracts";
import { ArrowUpRight, Check, Wallet } from "lucide-react";
import type { ReactNode } from "react";
import { cn, formatQuantity, toNumber } from "../chat/format";
import { TokenIcon } from "../chat/TokenLogo";
import { useTickNumber } from "./hooks";
import { TickUsd, WalletButton } from "./primitives";

/**
 * The end of a money flow (Send, Swap): a hero of what moved, the title, the amount as the star with its dollar value,
 * one quiet line of detail, then "View transaction" and Done at the bottom.
 */
export function SuccessView({
  hero,
  title,
  amount,
  signed = false,
  usd,
  line,
  explorerUrl,
  onDone,
  doneLabel = "Done",
  compact = false,
}: {
  hero: ReactNode;
  title: string;
  amount: Money;
  /** Prefix a green "+" (something arrived). */
  signed?: boolean;
  usd: number | null;
  line: ReactNode;
  explorerUrl: string | null;
  onDone: () => void;
  doneLabel?: string;
  compact?: boolean;
}) {
  const value = useTickNumber(toNumber(amount.amount, amount.token.decimals), 900);
  const { symbol } = amount.token;
  return (
    <div className="relative flex min-h-full flex-1 flex-col items-center text-center">
      <div className={cn("flex w-full flex-1 flex-col items-center justify-center", compact ? "pt-3" : "pt-10")}>
        {hero}
        <h2 className={cn("animate-wallet-rise font-display leading-tight [animation-delay:200ms]", compact ? "mt-4 text-[22px]" : "mt-7 text-[28px]")}>{title}</h2>
        <p className={cn("mt-1 max-w-full animate-wallet-rise font-display leading-none tracking-[-0.01em] break-words tabular-nums [animation-delay:260ms]", compact ? "text-[40px]" : "text-[54px]")}>
          {signed && <span className="text-ok">+</span>}
          {formatQuantity(value, symbol)}
          <small className="ml-2 font-mono text-[14px] tracking-normal text-muted">{symbol}</small>
        </p>
        <TickUsd value={usd} className={cn("animate-wallet-rise text-muted [animation-delay:300ms]", compact ? "mt-1.5 text-[14px]" : "mt-2.5 text-[16px]")} />
        <p className={cn("animate-wallet-rise text-muted text-pretty [animation-delay:360ms]", compact ? "mt-4 text-[13px]" : "mt-6 text-[14px]")}>{line}</p>
      </div>
      <div className={cn("flex w-full animate-wallet-rise flex-col items-center [animation-delay:420ms]", compact ? "mt-4 gap-1" : "mt-8 gap-2")}>
        {explorerUrl && (
          <a href={explorerUrl} target="_blank" rel="noreferrer noopener" className="inline-flex min-h-11 items-center gap-1 px-3 text-[14px] font-medium text-muted transition-colors hover:text-ink">
            View transaction
            <ArrowUpRight className="size-4" aria-hidden />
            <span className="sr-only">(opens Solana Explorer in a new tab)</span>
          </a>
        )}
        <WalletButton block size={compact ? "md" : "lg"} onClick={onDone}>
          {doneLabel}
        </WalletButton>
      </div>
    </div>
  );
}

const HERO = {
  regular: { box: "h-[100px] w-[116px]", from: "size-14", to: "size-[78px]", badge: "size-7 [&_svg]:size-4" },
  compact: { box: "h-[78px] w-[90px]", from: "size-11", to: "size-[60px]", badge: "size-6 [&_svg]:size-3.5" },
} as const;

/** What moved, as two marks: `from` sits back-left, `to` springs out of it to the front and lands with a check. */
export function SuccessHero({ from, to, compact = false }: { from: ReactNode; to: ReactNode; compact?: boolean }) {
  const size = HERO[compact ? "compact" : "regular"];
  return (
    <div aria-hidden className={cn("relative isolate shrink-0", size.box)}>
      <span className="pointer-events-none absolute -inset-12 -z-10 animate-wallet-reveal rounded-full bg-ok/12 blur-3xl [animation-delay:300ms]" />
      <span className={cn("absolute top-0 left-0 animate-wallet-pop", size.from)}>{from}</span>
      <span className={cn("absolute right-0 bottom-0 animate-wallet-land rounded-full ring-4 ring-bg [animation-delay:120ms]", size.to)}>
        {to}
        <span className={cn("absolute -right-1 -bottom-1 inline-flex animate-wallet-pop items-center justify-center rounded-full bg-ok text-bg ring-[3px] ring-bg [animation-delay:520ms]", size.badge)}>
          <Check strokeWidth={3.5} />
        </span>
      </span>
    </div>
  );
}

/** A token's logo filling a hero slot. */
export function HeroToken({ symbol, logoUrl }: { symbol: string; logoUrl: string | null }) {
  return (
    <span className="block size-full [&>*]:size-full [&>*]:text-[22px]!">
      <TokenIcon src={logoUrl} symbol={symbol} />
    </span>
  );
}

/** A person filling a hero slot: their initial, or a wallet glyph for a bare address. */
export function HeroPerson({ name }: { name: string | null }) {
  const initial = name?.trim().charAt(0).toUpperCase();
  return (
    <span className={cn("flex size-full items-center justify-center rounded-full font-display leading-none", initial ? "bg-accent-soft text-[30px] text-accent" : "bg-surface-2 text-muted")}>
      {initial ?? <Wallet className="size-[40%]" />}
    </span>
  );
}
