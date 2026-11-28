/**
 * Plain words for wallet things: amounts, rules, approval requests and where they stand. Written by code from the
 * stored data, so a rule's name, an approval's explanation and what the model is told about a decision all say
 * the same thing — and none of it is the model's own wording.
 */
import { type Approval, type ApprovalPayload, type Counterparty, formatUnits, type Money, type RuleParams } from "@lune/core/contracts";

export const money = ({ token, amount }: Money): string => `${formatUnits(amount, token.decimals)} ${token.symbol}`;
export const who = (counterparty: Counterparty): string => counterparty.name ?? counterparty.address;

/** Schedule units a rule can be asked for, in seconds. A month is 30 days. */
export const INTERVAL_SECONDS = { minute: 60, hour: 3_600, day: 86_400, week: 604_800, month: 2_592_000 } as const;

/** 604800 → "week", 1209600 → "2 weeks", 5400 → "90 minutes". */
function interval(seconds: number): string {
  const units = Object.entries(INTERVAL_SECONDS).reverse();
  const [unit, size] = units.find(([, unitSeconds]) => seconds % unitSeconds === 0) ?? ["second", 1];
  const count = seconds / size;
  return count === 1 ? unit : `${count} ${unit}s`;
}

/** What a rule does, in one line. Also the rule's name: "Buy 10 tUSD of SOL every week", "Morning brief · every day at 8:00". */
export function describeRule(params: RuleParams): string {
  switch (params.kind) {
    case "dca":
      return `Buy ${money(params.spend)} of ${params.buy.symbol} every ${interval(params.everySeconds)}`;
    case "price_trigger":
      return `${params.side === "buy" ? "Buy" : "Sell"} ${money(params.spend)} of ${params.token.symbol} when it goes ${params.when} $${params.priceUsd}`;
    case "recurring_pay":
      return `Pay ${who(params.to)} ${money(params.amount)} every ${interval(params.everySeconds)}`;
    case "brief":
      return `${params.at < "12:00" ? "Morning" : "Daily"} brief · every day at ${Number(params.at.slice(0, 2))}${params.at.slice(2)}`;
  }
}

/** What the owner is asked to approve, in one line. */
export function describeApproval(payload: ApprovalPayload): string {
  switch (payload.kind) {
    case "payment":
      return `Pay ${money(payload.amount)} to ${who(payload.to)}`;
    case "swap":
      return `Swap ${money(payload.sell)} for ${money(payload.buy)}`;
    case "add_contact_address":
      return `Save ${payload.address} as contact "${payload.contactName}"`;
    case "remove_contact_address":
      return `Remove ${payload.address} from contact "${payload.contactName}"`;
    case "create_rule":
      return `Start the rule "${payload.name}"`;
    case "update_allowance":
      return `Let the AI spend up to ${formatUnits(payload.periodLimit, payload.token.decimals)} ${payload.token.symbol} every ${interval(payload.periodSeconds)}`;
    case "add_signer":
      return `Add "${payload.label}" as an owner of the wallet`;
    case "remove_signer":
      return `Remove ${payload.label ? `"${payload.label}"` : "a key"} from the wallet's owners`;
  }
}

/** What saying yes means, beyond the one-line description. */
export function approvalConsequence(payload: ApprovalPayload): string {
  switch (payload.kind) {
    case "payment":
      return `Sends the money from the wallet to ${payload.to.address} right away. The recipient is ${payload.to.contactId ? "a saved contact" : "NOT a saved contact"}.`;
    case "swap":
      return `Trades at exactly this rate, or not at all if the market has moved since the quote.${payload.fee ? ` Lune's fee of ${money(payload.fee)} is part of what is sold.` : ""}`;
    case "add_contact_address":
      return "After this the AI may pay this address on its own, inside its allowance.";
    case "remove_contact_address":
      return "After this the AI can no longer pay this address on its own.";
    case "create_rule":
      return payload.params.kind === "brief"
        ? "After this the AI writes the brief into the chat every day, until the rule is paused. It moves no money."
        : "After this the AI runs the rule on its own, inside its allowance, until it is paused.";
    case "update_allowance":
      return "Changes how much the AI may spend on its own, without asking.";
    case "add_signer":
      return "This key becomes an owner: it can approve anything, including moving all funds.";
    case "remove_signer":
      return "This key can no longer approve anything for the wallet.";
  }
}

/** Where an approval stands, as a fact the model can repeat. A pending approval past its time counts as expired. */
export function approvalState(approval: Approval, now: Date): string {
  const status = approval.status === "pending" && new Date(approval.expiresAt) < now ? "expired" : approval.status;
  switch (status) {
    case "pending":
      return "WAITING for the owner; nothing has happened yet";
    case "approved":
      return "APPROVED by the owner, being carried out now";
    case "executed":
      return approval.signature ? `APPROVED by the owner and DONE: confirmed on-chain, signature ${approval.signature}` : "APPROVED by the owner and DONE";
    case "failed":
      return `approved by the owner but it FAILED: ${approval.error ?? "unknown error"}. Nothing moved`;
    case "rejected":
      return "REJECTED by the owner; nothing happened";
    case "expired":
      return "EXPIRED without a decision; nothing happened";
  }
}
