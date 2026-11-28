"use client";

import type { WidgetOf } from "@lune/agent/client";
import type { Counterparty, Money } from "@lune/core/contracts";
import { ShieldAlert } from "lucide-react";
import type { ComponentType, ReactNode } from "react";
import { formatMoney, formatQuantity, recipientLabel, shortAddress, toNumber } from "./format";
import { Amount, Card, ExplorerLink, LinkRow } from "./primitives";
import { useTickUp } from "./useTickUp";

/** The app's link from a transaction to its activity detail; renders nothing when it has none. */
export type TxLink = ComponentType<{ signature: string; children: ReactNode }>;

type TxResult = WidgetOf<"tx_result">;
type Blocked = WidgetOf<"blocked">;

function Recipient({ counterparty }: { counterparty: Counterparty }) {
  return counterparty.name ? (
    <span className="font-medium text-ink">{counterparty.name}</span>
  ) : (
    <span className="font-mono text-[14px] text-ink">{recipientLabel(counterparty)}</span>
  );
}

/** "Failed to send 1,342.18 tUSD to 9XeV…tR7x because it's over your daily cap." */
function Attempt({ verb, amount, counterparty, because }: { verb: string; amount: Money | null; counterparty: Counterparty | null; because?: string }) {
  return (
    <>
      {verb} {amount ? <span className="font-mono font-medium text-ink">{formatMoney(amount)}</span> : "it"}
      {counterparty && (
        <>
          {" "}
          to <Recipient counterparty={counterparty} />
        </>
      )}
      {because ? ` because ${because}.` : "."}
    </>
  );
}

/** The amount sent, counting up as the card arrives. */
function SentAmount({ money }: { money: Money }) {
  const value = useTickUp(toNumber(money.amount, money.token.decimals));
  return <Amount value={formatQuantity(value, money.token.symbol)} unit={money.token.symbol} />;
}

/** A transaction that didn't happen: shield, big plain title, one sentence, links. */
function StoppedCard({ title, children, footer }: { title: string; children: ReactNode; footer?: ReactNode }) {
  return (
    <Card glow="danger" role="alert">
      <div className="flex items-center gap-3">
        <span className="inline-flex size-10 shrink-0 items-center justify-center rounded-full bg-danger/15 text-danger">
          <ShieldAlert className="size-5" aria-hidden />
        </span>
        <h3 className="font-display text-[26px] leading-tight text-ink">{title}</h3>
      </div>
      <p className="mt-2.5 text-[15px] leading-snug text-muted">{children}</p>
      {footer}
    </Card>
  );
}

/** A transaction Lune signed: confirmed (green glow), or refused (by the on-chain daily cap or otherwise). A swap also says what it bought and Lune's fee. */
export function TxResultWidget({ widget: w, TxLink }: { widget: TxResult; TxLink?: TxLink }) {
  if (w.status === "failed") {
    return (
      <StoppedCard
        title={w.blockedByChain ? "Transaction rejected" : "Transaction failed"}
        footer={
          <LinkRow>
            <ExplorerLink href={w.explorerUrl} signature={w.signature} label="Failed tx" />
            {TxLink && <TxLink signature={w.signature}>What happened</TxLink>}
          </LinkRow>
        }
      >
        <Attempt verb={w.bought ? "Failed to swap" : "Failed to send"} amount={w.amount} counterparty={w.counterparty} because={w.blockedByChain ? "it's over your daily cap" : undefined} />
      </StoppedCard>
    );
  }
  return (
    <Card glow="ok">
      {w.amount && <SentAmount money={w.amount} />}
      {w.bought && (
        <p className="mt-2 text-[14px] text-muted">
          Swapped for <span className="font-mono font-medium text-ink">{formatMoney(w.bought)}</span>
          {w.fee && ` · Lune fee ${formatMoney(w.fee)}`}
        </p>
      )}
      {w.counterparty && (
        <p className="mt-2 flex min-w-0 items-center gap-1.5 text-[14px] text-muted">
          Sent to <Recipient counterparty={w.counterparty} />
          {w.counterparty.name && <span className="truncate font-mono text-[13px]">{shortAddress(w.counterparty.address)}</span>}
        </p>
      )}
      <LinkRow>
        <ExplorerLink href={w.explorerUrl} signature={w.signature} label="Explorer" />
        {TxLink && <TxLink signature={w.signature}>Details</TxLink>}
      </LinkRow>
    </Card>
  );
}

const BECAUSE: Record<Exclude<Blocked["reason"], "other">, string> = {
  destination_not_allowed: "they're not in your contacts",
  limit_exceeded: "it's over your daily cap",
};

/** Lune's server refused before any transaction existed: nothing to look up on-chain. */
export function BlockedWidget({ widget: w }: { widget: Blocked }) {
  return (
    <StoppedCard title="Transaction blocked">
      {w.reason === "other" ? (w.message ?? "Lune didn't send this payment.") : <Attempt verb="Didn't send" amount={w.amount} counterparty={w.counterparty} because={BECAUSE[w.reason]} />}
    </StoppedCard>
  );
}
