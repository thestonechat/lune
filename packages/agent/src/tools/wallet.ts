/**
 * Wallet tools. They turn what the user said ("send Nika 20 dollars") into exact values and hand them to the
 * wallet provider. Whether something executes or needs the owner is the provider's decision; the receipts and
 * approval cards are emitted here, by code, so the model can neither alter nor skip them.
 */
import { type ActivityItem, type Allowance, type Counterparty, formatUnits, type Money, parseUnits } from "@lune/core/contracts";
import { asSolanaAddress, isSolanaAddress } from "@lune/core/types";
import { z } from "zod";
import { approvalConsequence, approvalState, describeApproval, money, who } from "../describe";
import type { ActionOutcome, SwapOrder, WalletContact } from "../wallet/provider";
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

/** Every unbroken run of base58 characters in a text. An address in it is one of these, whole. */
const BASE58_RUNS = /[1-9A-HJ-NP-Za-km-z]+/g;

/**
 * Who a payment goes to. When that is not clear, the tool's result instead: what to ask the user, and for the UI
 * what was looked up and that Lune `didNot` go on ("didn't send anything"). Never guesses an address, and never
 * repeats to the model what it passed as `to`: the result becomes part of what the conversation "has seen".
 */
export async function resolveRecipient(to: string, context: ToolContext, didNot: string): Promise<Counterparty | ToolResult> {
  const contacts = await context.wallet.listContacts(context.userId);
  const text = to.trim();
  if (isSolanaAddress(text)) {
    const address = asSolanaAddress(text);
    const owner = contacts.find((contact) => contact.addresses.includes(address));
    // An address is the one thing a model has to copy letter by letter, and one wrong letter is another wallet: it has to
    // stand in the conversation whole, as written. A copy with an end cut off is only part of a run there, so it does not count.
    const given = new Set([...context.userTexts, ...context.toolOutputs].flatMap((seen) => seen.match(BASE58_RUNS) ?? []));
    if (!owner && !given.has(text)) {
      return {
        // Never names the address: this text joins the tool outputs, where it would make the mistyped address "given" for the next try.
        content: "That address is nowhere in this conversation, so it may have been mistyped. Never write an address from memory: ask the user to send it again.",
        summary: "Checked the address and couldn't find it in this chat",
        detail: `That address isn't in this chat as you wrote it, so Lune ${didNot}.`,
      };
    }
    return { address, name: owner?.name ?? null, contactId: owner?.id ?? null };
  }
  const matches = matchContacts(contacts, text);
  const [match] = matches;
  if (!match) {
    const known = contacts.map((contact) => contact.name).join(", ") || "none";
    return {
      content: `No saved contact goes by that name. Saved contacts: ${known}. Ask the user who they mean or for the address; never guess an address.`,
      summary: "Checked contacts and found no matches",
      detail: `${text} isn't in your contacts, so Lune ${didNot}.`,
    };
  }
  if (matches.length > 1) {
    const names = matches.map((contact) => contact.name).join(" or ");
    return { content: `That name could be ${names}. Ask the user which one.`, summary: "Checked contacts and found more than one match", detail: `"${text}" could be ${names}, so Lune ${didNot}.` };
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
        `NOT DONE. ${what} needs the owner's approval (${outcome.approval.reason ?? "outside what the AI may do alone"}). ` +
        "The user now sees an approval card and can confirm it with Face ID. Nothing has moved. Tell them briefly; do not call the tool again for this.",
      summary: "Asked for your approval",
      detail: stranger ? `${stranger}, so Lune didn't send anything and is asking you first.` : "That's outside what the AI may do on its own right now, so Lune is asking you first.",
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
      content: `DONE. ${what} is confirmed on-chain. The user sees the receipt, with a link to the transaction.`,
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

/** Longer than the wallet waits for the network to confirm a transaction (two minutes), so a payment or swap reports how it ended instead of being cut off first. */
const ACT_TIMEOUT_MS = 150_000;

const IN_PROGRESS: ToolResult = {
  content:
    "ALREADY IN PROGRESS. This very action is already being processed and the network has not confirmed it yet, so nothing was sent a second time. " +
    "Do not call the tool again for it: it may still go through. Tell the user it is not confirmed yet, and that their activity will show how it ended.",
  summary: "Found it still waiting for the network",
  detail: "This is already being processed and the network hasn't confirmed it yet, so Lune didn't send it a second time.",
};

/**
 * The outcome of `pay` or `swap`; null = it is under way and how it ends is not known yet: an earlier attempt of this
 * very call (the same idempotency key, after a crash or a timeout) is still being processed, or this one went out and
 * the network has not confirmed it in time. The provider says so with an error that carries `code: "conflict"`.
 */
async function outcomeOf(acting: Promise<ActionOutcome>): Promise<ActionOutcome | null> {
  return acting.catch((error: unknown) => {
    if (error instanceof Error && "code" in error && error.code === "conflict") return null;
    throw error;
  });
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
  timeoutMs: ACT_TIMEOUT_MS,
  label: ({ to, amount }) => `Paying ${isSolanaAddress(to.trim()) ? `${to.trim().slice(0, 4)}…${to.trim().slice(-4)}` : to} $${amount}…`,
  async execute({ to, amount, memo }, context) {
    const recipient = await resolveRecipient(to, context, "didn't send anything");
    if ("content" in recipient) return recipient;
    const { balance } = await context.wallet.getOverview(context.userId);
    const value: Money = { token: balance.token, amount: parseUnits(amount, balance.token.decimals).toString() };
    const outcome = await outcomeOf(context.wallet.pay(context.userId, { to: recipient, amount: value, memo: memo ?? null, idempotencyKey: context.toolCallId }));
    if (outcome === null) return IN_PROGRESS;
    return report(outcome, { what: `Paying ${money(value)} to ${who(recipient)}`, did: "sent it", to: recipient }, context);
  },
});

const swapInput = z.object({
  sell: z.string().min(1).describe('Token to sell, by symbol, e.g. "SOL". "USD" is the wallet\'s dollar token.'),
  buy: z.string().min(1).describe('Token to buy, by symbol, e.g. "SOL". "USD" is the wallet\'s dollar token.'),
  amount: amountSchema.describe("How much, as a plain number, e.g. 20 or 0.5."),
  amount_in: z
    .enum(["sell", "buy", "usd"])
    .default("sell")
    .describe('What the amount counts. "sell": that much of the token sold (the default). "buy": that much of the token bought. "usd": that many US dollars\' worth.'),
});
type SwapInput = z.output<typeof swapInput>;
const toOrder = ({ sell, buy, amount, amount_in }: SwapInput): SwapOrder => ({ sell, buy, amount, amountIn: amount_in });
/** "20 USD for SOL", "USD for 0.5 SOL", "$20 of SOL for USD". */
const pairOf = ({ sell, buy, amount, amount_in }: SwapInput): string =>
  amount_in === "buy" ? `${sell} for ${amount} ${buy}` : `${amount_in === "usd" ? `$${amount} of` : amount} ${sell} for ${buy}`;

export const quoteSwapTool = defineTool({
  name: "quote_swap",
  description:
    "What a swap would come to right now, without making it: what would be sold (Lune's fee included) and what would arrive. Shows the user a quote card. " +
    'Only for questions like "how much SOL would 20 dollars buy?". It trades nothing, and `swap` does not need it first.',
  input: swapInput,
  category: "wallet",
  kind: "read",
  label: (input) => `Getting a quote for ${pairOf(input)}…`,
  async execute(input, context) {
    const { quoteId, sell: sold, buy: bought, fee, feeBps, priceImpactPct, route, simulation, expiresAt } = await context.wallet.quoteSwap(context.userId, toOrder(input));
    context.show({ type: "swap_quote", quoteId, sell: sold, buy: bought, fee, feeBps, priceImpactPct, route, simulation, expiresAt });
    return {
      content: json({
        sell: money(sold),
        buy: money(bought),
        luneFee: `${money(fee)} (${feeBps / 100}%), already part of what is sold`,
        priceImpactPct,
        route,
        wouldSucceed: simulation.ok,
        warnings: simulation.warnings.map((warning) => warning.message),
        note: "Nothing was traded. The user sees this quote as a card. It is the price right now; to make the swap, call swap with the tokens and the amount: it prices the trade itself.",
      }),
      summary: "Got a swap quote",
    };
  },
});

/** "Swapping 20 tUSD for 0.15 tSOL (Lune's fee of 0.02 tUSD included)": the trade as the wallet priced it. "The swap" when it never got that far. */
function describeSwap(outcome: ActionOutcome): string {
  const swap = outcome.kind === "approval_required" ? outcome.approval.payload : outcome.kind === "executed" ? { kind: "swap" as const, sell: outcome.tx.amount, buy: outcome.tx.bought, fee: outcome.tx.fee } : null;
  if (swap?.kind !== "swap" || !swap.sell || !swap.buy) return "The swap";
  return `Swapping ${money(swap.sell)} for ${money(swap.buy)}${swap.fee ? ` (Lune's fee of ${money(swap.fee)} included)` : ""}`;
}

export const swapTool = defineTool({
  name: "swap",
  description:
    "Swap one token in the user's wallet for another, at the market price right now. The wallet prices the trade and makes it in this one step; the result says exactly what was traded. " +
    "A buy inside the AI's allowance, or a sale of a token the AI may sell on its own, goes through; otherwise the user gets an approval card. " +
    'Give the two tokens and the amount the user said: "buy 20 dollars of SOL" = sell USD, buy SOL, amount 20; "buy 0.5 SOL" = sell USD, buy SOL, amount 0.5, amount_in buy; ' +
    '"sell 0.1 SOL" = sell SOL, buy USD, amount 0.1; "sell 50 dollars of SOL" = sell SOL, buy USD, amount 50, amount_in usd.',
  input: swapInput,
  category: "wallet",
  kind: "act",
  timeoutMs: ACT_TIMEOUT_MS,
  label: (input) => `Swapping ${pairOf(input)}…`,
  async execute(input, context) {
    const outcome = await outcomeOf(context.wallet.swap(context.userId, { ...toOrder(input), idempotencyKey: context.toolCallId }));
    if (outcome === null) return IN_PROGRESS;
    return report(outcome, { what: describeSwap(outcome), did: "made the swap", to: null }, context);
  },
});

export const explainTransactionTool = defineTool({
  name: "explain_transaction",
  description:
    "What an approval request from this conversation will do if the user signs it: what it is, why they are being asked, and the simulated balance changes and warnings. " +
    "Shows the user the simulation. Use it when they ask what they are about to sign, or whether a request is safe.",
  input: z.object({
    request: z.number().int().min(1).optional().describe("The request's number in the list of approval requests from this conversation. Leave out for the latest one."),
  }),
  category: "wallet",
  kind: "read",
  label: () => "Reading the request…",
  async execute({ request }, context) {
    const asked = await context.approvals();
    const known = request === undefined ? asked.at(-1) : asked[request - 1];
    if (!known) {
      const none = asked.length === 0 ? "This conversation has not asked the user to approve anything." : `There is no request number ${request}: this conversation has ${asked.length}, numbered from 1.`;
      return { content: `${none} Tell the user; do not try other numbers.`, summary: "Looked for the request and found nothing" };
    }
    // The wallet's record is the fresh one, with its simulation; the conversation's copy stands in if the wallet no longer has it.
    const approval = (await context.wallet.getApproval(context.userId, known.id)) ?? known;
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
