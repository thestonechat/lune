/**
 * Smoke test of the AI's side of the wallet: calls the agent's `WalletProvider` the way its tools do, with no model
 * in between, on devnet. Run by the API smoke test (packages/core/scripts/api-smoke.ts), which sets the wallet up
 * and afterwards signs or rejects, as the owner, the seven approvals this leaves pending.
 *
 *   cd apps/web && bun --env-file=../../.env src/server/scripts/agent-smoke.ts <userId> <conversationId> <contactId> <contactAddress> <strangerAddress>
 *
 * Expects an allowance of 50 a day with none of it spent, a balance above 160, 2 tJUP, and the contact saved and confirmed.
 */
import type { ActionOutcome } from "@lune/agent";
import { formatUnits, parseUnits, type Approval, type Counterparty, type Money } from "@lune/core/contracts";
import { asSolanaAddress } from "@lune/core/types";
import { agentRuns, db } from "@lune/db";
import { walletFor } from "../agent-wallet";

const [userId, conversationId, contactId, contactAddress, strangerAddress] = process.argv.slice(2);
if (!userId || !conversationId || !contactId || !contactAddress || !strangerAddress) {
  console.error("usage: agent-smoke.ts <userId> <conversationId> <contactId> <contactAddress> <strangerAddress>");
  process.exit(2);
}
function check(condition: unknown, label: string): asserts condition {
  if (!condition) throw new Error(`FAILED: ${label}`);
  console.log(`  ok   ${label}`);
}

const wallet = walletFor(conversationId);
const { balance } = await wallet.getOverview(userId);
const dollar = balance.token;
const dollars = (amount: string): Money => ({ token: dollar, amount: parseUnits(amount, dollar.decimals).toString() });
/** Lune's fee on a swap of that many dollars. */
const fee = (amount: string) => ((BigInt(dollars(amount).amount) * BigInt(process.env.LUNE_FEE_BPS ?? 10)) / 10_000n).toString();
const contact: Counterparty = { address: asSolanaAddress(contactAddress), name: null, contactId };
const stranger: Counterparty = { address: asSolanaAddress(strangerAddress), name: null, contactId: null };
const pay = (to: Counterparty, amount: string, toolCall: string) => wallet.pay(userId, { to, amount: dollars(amount), memo: null, idempotencyKey: toolCall });
const warnings = (approval: Approval) => approval.simulation?.warnings.map((warning) => warning.code) ?? [];
/** How a call ended, for the line a check prints: when one fails, this says what came back instead. */
const ended = (outcome: ActionOutcome) =>
  outcome.kind === "executed"
    ? `${outcome.tx.status}${outcome.tx.error ? ` (${outcome.tx.error})` : ""} ${outcome.tx.explorerUrl}`
    : outcome.kind === "approval_required"
      ? `the owner is asked (${outcome.approval.reason})`
      : `refused (${outcome.blocked.message})`;

const [known] = await wallet.listContacts(userId);
check(known?.id === contactId && known.addresses[0] === contact.address, `the AI sees the contact ${known?.name} and its confirmed address`);

const sent = await pay(contact, "10", "pay-1");
check(sent.kind === "executed" && sent.tx.status === "confirmed" && sent.tx.counterparty?.name === known.name, `saved contact, inside the limit: paid by the AI key → ${sent.kind === "executed" ? sent.tx.explorerUrl : ""}`);
const retried = await pay(contact, "10", "pay-1");
check(retried.kind === "executed" && retried.tx.signature === sent.tx.signature, "the same tool call again pays nothing more");
check((await wallet.getAllowance(userId))?.remaining === dollars("40").amount, "the chain reports 40 of 50 left");

const first = await pay(stranger, "5", "pay-2");
check(
  first.kind === "approval_required" && first.approval.reason === "first-time recipient" && first.approval.simulation?.ok && (["not_in_allowlist", "first_time_recipient"] as const).every((code) => warnings(first.approval).includes(code)),
  "stranger, inside the limit: the owner is asked, warned it is no contact and was never paid",
);
const same = await pay(stranger, "5", "pay-2");
const asked = await pay(stranger, "5", "pay-3");
check([same, asked].every((outcome) => outcome.kind === "approval_required" && outcome.approval.id === first.approval.id), "the same tool call again, or the same request again, files no second approval");

const attack = await pay(stranger, "60", "pay-4");
check(attack.kind === "executed" && attack.tx.status === "failed" && attack.tx.blockedByChain, `stranger, over the whole limit: sent anyway, refused by the chain → ${attack.kind === "executed" ? attack.tx.explorerUrl : ""}`);

const broke = await pay(contact, "1000", "pay-5");
check(broke.kind === "blocked" && broke.blocked.reason === "other", `more than the balance: refused by Lune, nothing sent (${broke.kind === "blocked" ? broke.blocked.message : ""})`);

const big = await pay(contact, "100", "pay-6");
check(
  big.kind === "approval_required" && big.approval.reason === "over the daily allowance" && big.approval.simulation?.changes[0]?.delta === `-${dollars("100").amount}` && warnings(big.approval).includes("exceeds_allowance"),
  "saved contact, over the limit: the owner is asked, with a simulated −100",
);

const sol = await wallet.findToken(userId, "sol");
check(sol?.symbol === "tSOL", `asked for SOL, the wallet trades its test token ${sol?.symbol}`);
const held = async () => (await wallet.getOverview(userId)).portfolio.holdings.find((holding) => holding.token.mint === sol.mint);
check((await wallet.findToken(userId, "USD"))?.mint === dollar.mint, `"USD" is the wallet's dollar token, ${dollar.symbol}`);
// The agent's swaps carry no quote id: two tokens and an amount, priced when the swap is made. A quote is only ever an answer.
const quote = await wallet.quoteSwap(userId, { sell: "USD", buy: "SOL", amount: "10", amountIn: "sell" });
check(
  quote.simulation.ok && BigInt(quote.buy.amount) > 0n && quote.fee.amount === fee("10") && quote.simulation.fees?.lune?.amount === quote.fee.amount,
  `quote: 10 ${dollar.symbol} → ${formatUnits(quote.buy.amount, sol.decimals)} ${sol.symbol}, Lune fee ${formatUnits(quote.fee.amount, dollar.decimals)} ${dollar.symbol}, ${quote.route}`,
);
check(!(await held()) && (await wallet.getAllowance(userId))?.remaining === dollars("40").amount, "a quote trades nothing and spends nothing");
/** Whether two amounts are within 1% of each other: the market moves between two quotes. */
const near = (a: bigint, b: bigint) => (a > b ? a - b : b - a) * 100n <= b;
const buying = { sell: "USD", buy: "SOL", amount: "10", amountIn: "sell" } as const;
const bought = await wallet.swap(userId, { ...buying, idempotencyKey: "swap-1" });
check(
  bought.kind === "executed" && bought.tx.status === "confirmed" && bought.tx.amount?.amount === dollars("10").amount && bought.tx.fee?.amount === fee("10") && bought.tx.bought && near(BigInt(bought.tx.bought.amount), BigInt(quote.buy.amount)),
  `buy inside the limit, priced and made in one call: one transaction, signed by the AI key → ${ended(bought)}`,
);
const position = await held();
check(
  position?.amount === bought.tx.bought.amount && (position.valueUsd ?? 0) > 9 && (await wallet.getAllowance(userId))?.remaining === dollars("30").amount,
  `the vault holds the ${formatUnits(position?.amount ?? "0", sol.decimals)} ${sol.symbol} the receipt says, worth $${position?.valueUsd?.toFixed(2)}; 10 of the allowance went, fee included`,
);
const again = await wallet.swap(userId, { ...buying, idempotencyKey: "swap-1" });
check(
  again.kind === "executed" && again.tx.signature === bought.tx.signature && again.tx.bought?.amount === bought.tx.bought.amount && (await held())?.amount === position.amount,
  "the same tool call again swaps nothing more, and its receipt is the trade that was made",
);

// The amount can also be what to buy, or a worth in dollars.
const exact = await wallet.quoteSwap(userId, { sell: "USD", buy: "SOL", amount: "0.01", amountIn: "buy" });
check(
  exact.buy.amount === parseUnits("0.01", sol.decimals).toString() && near(BigInt(exact.sell.amount) * BigInt(quote.buy.amount), BigInt(quote.sell.amount) * BigInt(exact.buy.amount)),
  `asked what 0.01 ${sol.symbol} costs: ${formatUnits(exact.sell.amount, dollar.decimals)} ${dollar.symbol} for exactly that, at the same price`,
);
const worth = await wallet.quoteSwap(userId, { sell: "SOL", buy: "USD", amount: "5", amountIn: "usd" });
check(
  worth.sell.token.mint === sol.mint && near(BigInt(worth.buy.amount), BigInt(dollars("5").amount)),
  `asked what 5 dollars' worth of ${sol.symbol} sells for: ${formatUnits(worth.sell.amount, sol.decimals)} ${sol.symbol} → ${formatUnits(worth.buy.amount, dollar.decimals)} ${dollar.symbol}`,
);

// One token for another, neither of them the dollar token. What the AI key sells here is tSOL, which its role lets go to the bank.
const crossed = await wallet.swap(userId, { sell: "SOL", buy: "ETH", amount: formatUnits(BigInt(position.amount) / 2n, sol.decimals), amountIn: "sell", idempotencyKey: "swap-5" });
check(
  crossed.kind === "executed" && crossed.tx.status === "confirmed" && crossed.tx.bought && crossed.tx.fee?.token.mint === sol.mint && (await wallet.getAllowance(userId))?.remaining === dollars("30").amount,
  `half of it for ${crossed.kind === "executed" && crossed.tx.bought ? `${formatUnits(crossed.tx.bought.amount, crossed.tx.bought.token.decimals)} ${crossed.tx.bought.token.symbol}` : "tETH"}: signed by the AI key, the fee in ${sol.symbol}, nothing out of the allowance → ${ended(crossed)}`,
);
const selling = await wallet.swap(userId, { sell: "SOL", buy: "USD", amount: formatUnits((await held())?.amount ?? "0", sol.decimals), amountIn: "sell", idempotencyKey: "swap-2" });
check(
  selling.kind === "executed" && selling.tx.status === "confirmed" && selling.tx.bought && !(await held()) && (await wallet.getAllowance(userId))?.remaining === dollars("30").amount,
  `selling the rest for ${selling.kind === "executed" && selling.tx.bought ? formatUnits(selling.tx.bought.amount, dollar.decimals) : "some"} ${dollar.symbol}: the AI key may, on its own, and the allowance stays where it was → ${ended(selling)}`,
);
const signedFor = await wallet.swap(userId, { sell: "JUP", buy: "USD", amount: "2", amountIn: "sell", idempotencyKey: "swap-6" });
check(
  signedFor.kind === "approval_required" && signedFor.approval.reason === "selling tJUP takes your signature" && signedFor.approval.simulation?.ok && signedFor.approval.simulation.changes.length === 2,
  "selling tJUP, a token the AI's role does not name: the AI key cannot move it, the owner is asked",
);
const oversold = await wallet.swap(userId, { sell: "SOL", buy: "USD", amount: "5", amountIn: "sell", idempotencyKey: "swap-3" });
check(oversold.kind === "blocked", "selling more than the wallet holds is refused");
const unknown = await wallet.swap(userId, { sell: "USD", buy: "DOGE", amount: "1", amountIn: "sell", idempotencyKey: "swap-7" }).then(
  () => null,
  (error: unknown) => (error instanceof Error ? error.message : null),
);
check(unknown?.includes("DOGE"), `a token the wallet does not know is named in the refusal: ${unknown}`);

// A round amount to buy, about 45 dollars of it: over what is left of the allowance, so it is the owner's to sign.
const wanted = ((BigInt(quote.buy.amount) * 45n) / 10n / 1_000_000n) * 1_000_000n;
const waiting = await wallet.swap(userId, { sell: "USD", buy: "SOL", amount: formatUnits(wanted, sol.decimals), amountIn: "buy", idempotencyKey: "swap-4" });
check(
  waiting.kind === "approval_required" &&
    waiting.approval.reason === "over the daily allowance" &&
    waiting.approval.payload.kind === "swap" &&
    waiting.approval.payload.buy.amount === wanted.toString() &&
    near(BigInt(waiting.approval.payload.sell.amount), BigInt(dollars("45").amount)) &&
    waiting.approval.payload.fee?.amount === ((BigInt(waiting.approval.payload.sell.amount) * BigInt(process.env.LUNE_FEE_BPS ?? 10)) / 10_000n).toString() &&
    waiting.approval.simulation?.ok &&
    waiting.approval.simulation.fees?.lune?.amount === waiting.approval.payload.fee.amount &&
    warnings(waiting.approval).includes("exceeds_allowance"),
  `buying exactly ${formatUnits(wanted, sol.decimals)} ${sol.symbol}, over the limit: the owner is asked for ${waiting.kind === "approval_required" && waiting.approval.payload.kind === "swap" ? formatUnits(waiting.approval.payload.sell.amount, dollar.decimals) : "about 45"} ${dollar.symbol}, Lune's fee shown`,
);

const refused = await wallet.requestRule(userId, { name: "Pay a stranger", params: { kind: "recurring_pay", to: stranger, amount: dollars("1"), everySeconds: 3600, memo: null }, idempotencyKey: "rule-1" }).then(
  () => false,
  () => true,
);
check(refused, "a rule that pays a stranger cannot even be asked for");
const rule = await wallet.requestRule(userId, { name: "Buy 2 of SOL every hour", params: { kind: "dca", spend: dollars("2"), buy: sol, everySeconds: 3600 }, idempotencyKey: "rule-2" });
check(rule.payload.kind === "create_rule" && rule.status === "pending" && (await wallet.listRules(userId)).length === 0, "a DCA rule is an approval, not a rule, until the owner confirms");
check((await wallet.getApproval(userId, rule.id))?.id === rule.id && (await wallet.getApproval(userId, crypto.randomUUID())) === null, "the AI can read its approvals, and only real ones");
const brief = await wallet.requestRule(userId, { name: "Morning brief · every day at 8:00", params: { kind: "brief", at: "08:00" }, idempotencyKey: "rule-3" });
check(brief.payload.kind === "create_rule" && brief.status === "pending", "a daily brief is a rule like any other: it waits for the owner");
const takeProfit = await wallet.requestRule(userId, { name: "Sell 3 of SOL above $1", params: { kind: "price_trigger", token: sol, when: "above", priceUsd: 1, side: "sell", spend: dollars("3") }, idempotencyKey: "rule-4" });
check(takeProfit.payload.kind === "create_rule" && takeProfit.status === "pending", "so is a rule that sells once a price is reached");

// A run can end before a call's result is stored; the conversation's next run then makes the very same call again.
await db.insert(agentRuns).values({ conversationId, userId, inputText: "smoke test: a later run", model: "none", status: "completed" });
const replayed = await pay(contact, "10", "pay-1");
const refiled = await pay(stranger, "5", "pay-2");
check(
  replayed.kind === "executed" && replayed.tx.signature === sent.tx.signature && refiled.kind === "approval_required" && refiled.approval.id === first.approval.id && (await wallet.getAllowance(userId))?.remaining === dollars("30").amount,
  "a later run that makes the same tool calls again pays nothing more and files no second approval",
);
process.exit(0);
