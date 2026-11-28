/**
 * Wallet tools. They turn what the user said ("send Nika 20 dollars") into exact values and hand them to the
 * wallet provider. Whether something executes or needs the owner is the provider's decision; the receipts and
 * approval cards are emitted here, by code, so the model can neither alter nor skip them.
 */
import { type ActivityItem, type Allowance, type Counterparty, formatUnits, type Money, parseUnits } from "@lune/core/contracts";
import { asSolanaAddress, isSolanaAddress } from "@lune/core/types";
import { z } from "zod";
import { approvalConsequence, approvalState, describeApproval, money, who } from "../describe";
import type { ActionOutcome, WalletContact } from "../wallet/provider";
import { defineTool, json, type ToolContext, type ToolResult } from "./registry";

/** "20", 20, "20.50" → "20.5"-style decimal text; null if it is not a positive amount. */
export const amountSchema = z
  .union([z.number(), z.string()])
  .transform((value) => String(value).trim().replace(/^\$/, "").replace(/,/g, ""))
  .refine((text) => /^\d+(\.\d+)?$/.test(text) && Number(text) > 0, "Expected a positive amount like 20 or 12.5");

export const getBalanceTool = defineTool({
  name: "get_balance",
  description: "The user's spendable balance, and how much of it the AI may spend on its own today (the allowance).",
  input: z.object({}),
  category: "wallet",
  kind: "read",
  label: () => "Checking your balance…",
  async execute(_input, context) {
    const [{ balance }, allowance] = await Promise.all([context.wallet.getOverview(context.userId), context.wallet.getAllowance(context.userId)]);
    return {
      content: json({
        balance: money(balance),
        aiAllowance:
          allowance === null
            ? "none: every payment needs the owner's approval"
            : {
                limit: `${money({ token: allowance.token, amount: allowance.periodLimit })} per ${allowance.periodSeconds / 3600}h`,
                spent: money({ token: allowance.token, amount: allowance.spent }),
                remaining: money({ token: allowance.token, amount: allowance.remaining }),
                resetsAt: allowance.resetsAt,
              },
      }),
      summary: "Checked your balance",
    };
  },
});

export const getPortfolioTool = defineTool({
  name: "get_portfolio",
  description: "Everything the user holds: tokens, amounts, USD value and 24h change.",
  input: z.object({}),
  category: "wallet",
  kind: "read",
  label: () => "Looking at your portfolio…",
  async execute(_input, context) {
    const { portfolio } = await context.wallet.getOverview(context.userId);
    return {
      content: json({
        totalUsd: portfolio.totalUsd,
        change24hUsd: portfolio.change24hUsd,
        change24hPct: portfolio.change24hPct,
        holdings: portfolio.holdings.map((holding) => ({
          amount: money(holding),
          priceUsd: holding.priceUsd,
          valueUsd: holding.valueUsd,
          change24hPct: holding.change24hPct,
        })),
      }),
      summary: "Looked at your portfolio",
    };
  },
});

function describeActivity(item: ActivityItem): Record<string, unknown> {
  const base = { at: item.at, status: item.status, by: item.signer };
  switch (item.type) {
    case "payment":
      return { ...base, type: item.direction === "outgoing" ? "sent" : "received", amount: money(item.amount), counterparty: who(item.counterparty), memo: item.memo };
    case "swap":
      return { ...base, type: "swap", sold: money(item.sold), bought: money(item.bought) };
    case "rule_run":
      return { ...base, type: "rule", rule: item.rule.name, summary: item.summary };
    case "blocked":
      return {
        ...base,
        type: "blocked",
        amount: item.amount && money(item.amount),
        counterparty: item.counterparty && who(item.counterparty),
        reason: item.reason,
        blockedBy: item.blockedBy,
      };
  }
}

export const getHistoryTool = defineTool({
  name: "get_history",
  description: "Recent wallet activity, newest first: payments sent and received, swaps, rule runs, and attempts that were blocked.",
  input: z.object({ limit: z.number().int().min(1).max(25).default(10).describe("How many items. Default 10.") }),
  category: "wallet",
  kind: "read",
  label: () => "Looking at recent activity…",
  async execute({ limit }, context) {
    const items = await context.wallet.getHistory(context.userId, limit);
    return { content: json({ activity: items.map(describeActivity) }), summary: "Looked at recent activity" };
  },
});

export const listContactsTool = defineTool({
  name: "list_contacts",
  description: "The user's saved contacts: names, other names they go by, and their addresses. Only the owner can add or change contacts.",
  input: z.object({}),
  category: "wallet",
  kind: "read",
  label: () => "Checking your contacts…",
  async execute(_input, context) {
    const contacts = await context.wallet.listContacts(context.userId);
    return {
      content: json({ contacts: contacts.map(({ name, aliases, kind, addresses }) => ({ name, aliases, kind, addresses })) }),
      summary: contacts.length > 0 ? "Checked your contacts" : "Checked your contacts and found none",
    };
  },
});

const normalize = (text: string): string => text.trim().toLowerCase().replace(/\s+/g, " ");

/** Contacts a spoken name could mean: an exact name/alias match wins outright, otherwise every partial match. */
function matchContacts(contacts: readonly WalletContact[], name: string): WalletContact[] {
  const wanted = normalize(name).replace(/^my /, "");
  const names = (contact: WalletContact): string[] => [contact.name, ...contact.aliases].map((value) => normalize(value).replace(/^my /, ""));
  const exact = contacts.filter((contact) => names(contact).includes(wanted));
  if (exact.length > 0) return exact;
  return contacts.filter((contact) => names(contact).some((value) => value.split(" ").includes(wanted) || value.startsWith(wanted)));
}

/**
 * Who a payment goes to. When that is not clear, the tool's result instead: what to ask the user, and for the UI
 * what was looked up and that Lune `didNot` go on ("didn't send anything"). Never guesses an address.
 */
export async function resolveRecipient(to: string, context: ToolContext, didNot: string): Promise<Counterparty | ToolResult> {
  const contacts = await context.wallet.listContacts(context.userId);
  const text = to.trim();
  if (isSolanaAddress(text)) {
    const address = asSolanaAddress(text);
    const owner = contacts.find((contact) => contact.addresses.includes(address));
    return { address, name: owner?.name ?? null, contactId: owner?.id ?? null };
  }
  const matches = matchContacts(contacts, text);
  const [match] = matches;
  if (!match) {
    const known = contacts.map((contact) => contact.name).join(", ") || "none";
    return {
      content: `No saved contact matches "${to}". Saved contacts: ${known}. Ask the user who they mean or for the address; never guess an address.`,
      summary: "Checked contacts and found no matches",
      detail: `${text} isn't in your contacts, so Lune ${didNot}.`,
    };
  }
  if (matches.length > 1) {
    const names = matches.map((contact) => contact.name).join(" or ");
    return { content: `"${to}" could be ${names}. Ask the user which one.`, summary: "Checked contacts and found more than one match", detail: `"${text}" could be ${names}, so Lune ${didNot}.` };
  }
  const [address] = match.addresses;
  if (!address) {
    return { content: `${match.name} has no saved address. Ask the user for it.`, summary: "Checked contacts and found no address", detail: `${match.name} has no saved address, so Lune ${didNot}.` };
  }
  return { address, name: match.name, contactId: match.id };
}

/** "your 50 tUSD daily cap", as far as the allowance is known. */
function capOf(allowance: Allowance | null): string {
  if (allowance === null) return "your spending cap";
  return `your ${money({ token: allowance.token, amount: allowance.periodLimit })} ${allowance.periodSeconds === 86_400 ? "daily" : "spending"} cap`;
}

/**
 * Emits the receipt or approval card, tells the model exactly what happened, and says it to the user in the step
 * itself: what happened (`summary`) and why (`detail`), both written here from the outcome.
 * `what` = "Paying 20 tUSD to Nika Beridze", `did` = "sent it"; `to` = who is paid (null for a swap).
 */
async function report(outcome: ActionOutcome, action: { what: string; did: string; to: Counterparty | null }, context: ToolContext): Promise<ToolResult> {
  const { what, did, to } = action;
  const stranger = to !== null && to.contactId === null ? `${to.name ?? "This address"} isn't in your contacts` : null;
  if (outcome.kind === "approval_required") {
    context.requestApproval(outcome.approval);
    return {
      content:
        `NOT DONE. ${what} needs the owner's approval (${outcome.approval.reason ?? "outside what the AI may do alone"}; approval id ${outcome.approval.id}). ` +
        "The user now sees an approval card and can confirm it with Face ID. Nothing has moved. Tell them briefly; do not call the tool again for this.",
      summary: "Asked for your approval",
      detail: stranger ? `${stranger}, so Lune didn't send anything and is asking you first.` : "That's more than the AI may spend on its own right now, so Lune is asking you first.",
    };
  }
  if (outcome.kind === "blocked") {
    const { reason, message, amount, counterparty } = outcome.blocked;
    context.show({ type: "blocked", reason, amount, counterparty });
    return {
      content: `BLOCKED. ${what} was refused by Lune before any transaction was made: ${message} Nothing has moved. Tell the user plainly; do not retry.`,
      summary: "Transaction blocked by Lune",
      detail:
        reason === "destination_not_allowed" && stranger
          ? `${stranger}, so Lune didn't send anything.`
          : reason === "limit_exceeded"
            ? `That's over ${capOf(await context.wallet.getAllowance(context.userId))}, so Lune didn't send anything.`
            : message,
    };
  }
  context.show({ type: "tx_result", ...outcome.tx });
  if (outcome.tx.status === "confirmed") {
    return {
      content: `DONE. ${what} is confirmed on-chain (signature ${outcome.tx.signature}). The user sees the receipt.`,
      summary: "Confirmed a transaction",
      detail: `This was within what the AI may do on its own, so Lune ${did} without asking.`,
    };
  }
  const content =
    `FAILED. ${what} was rejected${outcome.tx.blockedByChain ? " by the blockchain itself" : ""}: ${outcome.tx.error ?? "unknown error"}. ` +
    "Nothing has moved. The user sees the failed transaction. Tell them plainly; do not retry.";
  if (!outcome.tx.blockedByChain) return { content, summary: "Transaction failed", detail: "The network didn't accept this transaction, so nothing moved." };
  return { content, summary: "Transaction rejected on-chain", detail: `That's over ${capOf(await context.wallet.getAllowance(context.userId))}, so Solana refused it.` };
}

export const payTool = defineTool({
  name: "pay",
  description:
    "Send money from the user's wallet. Inside the AI's allowance and to a saved contact it goes through right away; otherwise the user gets an approval card. " +
    "Call it only when the user asked for this payment, with the recipient and amount they gave.",
  input: z.object({
    to: z.string().min(1).describe('A saved contact\'s name ("Nika", "mom") or a Solana address the user gave.'),
    amount: amountSchema.describe("Amount in the wallet's dollar token, e.g. 20 or 12.5."),
    memo: z.string().max(120).optional().describe("Optional short note for the payment."),
  }),
  category: "wallet",
  kind: "act",
  timeoutMs: 90_000,
  label: ({ to, amount }) => `Paying ${isSolanaAddress(to.trim()) ? `${to.trim().slice(0, 4)}…${to.trim().slice(-4)}` : to} $${amount}…`,
  async execute({ to, amount, memo }, context) {
    const recipient = await resolveRecipient(to, context, "didn't send anything");
    if ("content" in recipient) return recipient;
    const { balance } = await context.wallet.getOverview(context.userId);
    const value: Money = { token: balance.token, amount: parseUnits(amount, balance.token.decimals).toString() };
    const outcome = await context.wallet.pay(context.userId, { to: recipient, amount: value, memo: memo ?? null, idempotencyKey: context.toolCallId });
    return report(outcome, { what: `Paying ${money(value)} to ${who(recipient)}`, did: "sent it", to: recipient }, context);
  },
});

export const quoteSwapTool = defineTool({
  name: "quote_swap",
  description:
    "Get a quote for swapping one token for another: what is sold (Lune's fee included), exactly what arrives, and the simulated balance changes. " +
    "Shows the user a quote card. Nothing is traded until `swap` is called with the quote id.",
  input: z.object({
    sell: z.string().min(1).describe('Token to sell, by symbol, e.g. "tUSD".'),
    buy: z.string().min(1).describe('Token to buy, by symbol, e.g. "SOL".'),
    amount: amountSchema.describe("How much of the sell token to swap, e.g. 20."),
  }),
  category: "wallet",
  kind: "read",
  label: ({ sell, buy, amount }) => `Getting a quote for ${amount} ${sell} to ${buy}…`,
  async execute({ sell, buy, amount }, context) {
    const { quoteId, sell: sold, buy: bought, fee, feeBps, priceImpactPct, route, simulation, expiresAt } = await context.wallet.quoteSwap(context.userId, { sell, buy, sellAmount: amount });
    context.show({ type: "swap_quote", quoteId, sell: sold, buy: bought, fee, feeBps, priceImpactPct, route, simulation, expiresAt });
    return {
      content: json({
        quoteId,
        sell: money(sold),
        buy: `${money(bought)}, exactly: the swap pays this or is refused`,
        luneFee: `${money(fee)} (${feeBps / 100}%), already part of what is sold`,
        priceImpactPct,
        route,
        wouldSucceed: simulation.ok,
        warnings: simulation.warnings.map((warning) => warning.message),
        expiresAt,
        note: "The user sees this quote as a card. Call swap with quoteId only after they say to go ahead.",
      }),
      summary: "Got a swap quote",
    };
  },
});

export const swapTool = defineTool({
  name: "swap",
  description: "Execute a swap from a quote the user agreed to. Inside the AI's allowance it goes through; otherwise the user gets an approval card.",
  input: z.object({ quote_id: z.string().min(1).describe("The quoteId returned by quote_swap.") }),
  category: "wallet",
  kind: "act",
  timeoutMs: 90_000,
  label: () => "Swapping…",
  async execute({ quote_id }, context) {
    const outcome = await context.wallet.swap(context.userId, { quoteId: quote_id, idempotencyKey: context.toolCallId });
    return report(outcome, { what: "The swap", did: "made the swap", to: null }, context);
  },
});

const UUID = /[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/i;

export const explainTransactionTool = defineTool({
  name: "explain_transaction",
  description:
    "What an approval request will do if the user signs it: what it is, why they are being asked, and the simulated balance changes and warnings. " +
    "Shows the user the simulation. Use it when they ask what they are about to sign, or whether a request is safe.",
  input: z.object({ approval_id: z.string().min(1).describe("The approval's id, from a tool result or the approvals list, or its /approve/… link.") }),
  category: "wallet",
  kind: "read",
  label: () => "Reading the request…",
  async execute({ approval_id }, context) {
    const id = UUID.exec(approval_id)?.[0];
    const approval = id ? await context.wallet.getApproval(context.userId, id) : null;
    if (!approval) return { content: `The user has no approval request "${approval_id}". Use an id from this conversation; never guess one.`, summary: "Looked for the request and found nothing" };
    const what = describeApproval(approval.payload);
    const { simulation } = approval;
    if (simulation) context.show({ type: "simulation", title: what, simulation });
    return {
      content: json({
        request: what,
        ifApproved: approvalConsequence(approval.payload),
        whyTheOwnerIsAsked: approval.reason,
        state: approvalState(approval, new Date()),
        simulated: simulation
          ? {
              wouldSucceed: simulation.ok,
              balanceChanges: simulation.changes.map(({ token, delta }) => `${delta.startsWith("-") ? "" : "+"}${formatUnits(delta, token.decimals)} ${token.symbol}`),
              warnings: simulation.warnings.map((warning) => `${warning.severity}: ${warning.message}`),
              error: simulation.error,
            }
          : "not simulated: this request moves no funds by itself",
        note: simulation ? "The user sees the simulated balance changes as a card. Say in plain words what signing does and point out any warning." : undefined,
      }),
      summary: simulation ? "Simulated the transaction" : "Read the request",
      detail: `${what}. ${approvalConsequence(approval.payload)}`,
    };
  },
});
