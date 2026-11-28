import type { Approval, Counterparty, Money } from "@lune/core/contracts";
import { OctagonX, Sparkles } from "lucide-react";
import type { ReactNode } from "react";
import { cn, formatDelta, formatQuantity, formatUsd, shortAddress, toNumber } from "../../chat/format";
import { Card } from "../../chat/primitives";
import { Shimmer, WalletButton } from "../primitives";
import { WarningRows } from "./AddressWarnings";
import { groupAddress } from "./draft";

interface SendReviewProps {
  recipient: Counterparty;
  amount: Money;
  usd: number | null;
  /** null while POST /api/send is creating it. */
  approval: Approval | null;
  /** The server refused to create it (over balance, unknown token …): its sentence. */
  error: string | null;
  onRetry?: () => void;
  compact?: boolean;
  /** The signing control (Face ID / password), shown once the approval can be signed. */
  children?: ReactNode;
}

/** The review sheet's body: who, how much, what the simulation says will change, and the sign control. */
export function SendReview({ recipient, amount, usd, approval, error, onRetry, compact = false, children }: SendReviewProps) {
  const simulation = approval?.simulation ?? null;
  const text = compact ? "text-[13px]" : "text-[15px]";
  return (
    <div className={compact ? "space-y-3" : "space-y-4"}>
      <div className="text-center">
        <p className={cn("font-display leading-none tracking-[-0.015em] tabular-nums", compact ? "text-[40px]" : "text-[52px]")}>
          {formatQuantity(toNumber(amount.amount, amount.token.decimals), amount.token.symbol)}
          <small className={cn("ml-2 font-mono tracking-normal text-muted", compact ? "text-[13px]" : "text-[15px]")}>{amount.token.symbol}</small>
        </p>
        {usd !== null && <p className={cn("mt-1.5 text-muted tabular-nums", text)}>{formatUsd(usd)}</p>}
      </div>

      <Card className={compact ? "p-3" : undefined}>
        <dl className={cn("grid grid-cols-[auto_1fr] items-center gap-x-4", compact ? "gap-y-2.5" : "gap-y-3", text)}>
          <dt className="self-start text-muted">To</dt>
          {recipient.name ? (
            <dd className="min-w-0 text-right">
              <span className="block truncate font-medium">{recipient.name}</span>
              <span className="block font-mono text-[0.85em] text-muted">{shortAddress(recipient.address)}</span>
            </dd>
          ) : (
            // A new address is shown whole, in four-character groups, so it can be checked character by character.
            <dd className={cn("col-span-2 -mt-1 font-mono leading-relaxed text-pretty", compact ? "text-[0.88em] tracking-[-0.03em]" : "text-[0.9em]")}>{groupAddress(recipient.address)}</dd>
          )}
          <dt className="text-muted">Balance change</dt>
          <dd className="text-right font-mono tabular-nums">
            {simulation ? simulation.changes.map((c) => <span key={c.token.mint} className="block">{formatDelta(c)}</span>) : error ? "—" : <Shimmer className="ml-auto h-4 w-24" />}
          </dd>
          <dt className="text-muted">Fees</dt>
          <dd className="inline-flex items-center justify-end gap-1.5 text-ok">
            <Sparkles aria-hidden className="size-3.5" />
            Covered by Lune
          </dd>
        </dl>
      </Card>

      {error ? (
        <div role="alert" className={cn("flex items-start gap-2.5 rounded-xl border border-danger/40 bg-danger/10 p-3 leading-snug", text)}>
          <OctagonX aria-hidden className="mt-0.5 size-4 shrink-0 text-danger" />
          <span className="flex-1">{error}</span>
          {onRetry && (
            <button type="button" onClick={onRetry} className="shrink-0 font-medium text-accent hover:text-accent-strong">
              Retry
            </button>
          )}
        </div>
      ) : simulation ? (
        <>
          {!simulation.ok && (
            <p className={cn("flex items-center gap-2 font-medium text-danger", text)}>
              <OctagonX aria-hidden className="size-4 shrink-0" />
              Solana would reject this as it is
            </p>
          )}
          <WarningRows warnings={simulation.warnings} compact={compact} />
        </>
      ) : (
        <Shimmer className="h-11 w-full rounded-xl" />
      )}

      {children}
    </div>
  );
}

/** The transaction went out and failed: one sentence from the server, then try again or leave. */
export function SendFailed({ message, onRetry, onDone, compact = false }: { message: string | null; onRetry: () => void; onDone: () => void; compact?: boolean }) {
  return (
    <div className="space-y-3 motion-safe:animate-wallet-rise">
      <Card glow="danger" className={compact ? "p-4" : "p-5"}>
        <h3 className={cn("font-display leading-tight", compact ? "text-[24px]" : "text-[28px]")}>Couldn&apos;t send</h3>
        <p className={cn("mt-1.5 text-muted text-pretty", compact ? "text-[13px]" : "text-[15px]")}>{message ?? "The transaction failed and nothing moved."}</p>
      </Card>
      <WalletButton block size={compact ? "md" : "lg"} onClick={onRetry}>
        Try again
      </WalletButton>
      <WalletButton block variant="ghost" size={compact ? "md" : "lg"} onClick={onDone}>
        Done
      </WalletButton>
    </div>
  );
}
