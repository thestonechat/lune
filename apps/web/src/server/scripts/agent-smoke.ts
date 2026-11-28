/**
 * Smoke test of the AI's side of the wallet: calls the agent's `WalletProvider` the way its tools do, with no model
 * in between, on devnet. Run by the API smoke test (packages/core/scripts/api-smoke.ts), which sets the wallet up
 * and afterwards signs or rejects, as the owner, the six approvals this leaves pending.
 *
 *   cd apps/web && bun --env-file=../../.env src/server/scripts/agent-smoke.ts <userId> <conversationId> <contactId> <contactAddress> <strangerAddress>
 *
 * Expects an allowance of 50 a day with none of it spent, a balance above 160, and the contact saved and confirmed.
 */
import { formatUnits, parseUnits, type Approval, type Counterparty, type Money } from "@lune/core/contracts";
import { asSolanaAddress } from "@lune/core/types";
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
const quote = await wallet.quoteSwap(userId, { sell: dollar.symbol, buy: "SOL", sellAmount: "10" });
check(
  quote.simulation.ok && BigInt(quote.buy.amount) > 0n && quote.fee.amount === fee("10") && quote.simulation.fees?.lune?.amount === quote.fee.amount,
  `quote: 10 ${dollar.symbol} → ${formatUnits(quote.buy.amount, sol.decimals)} ${sol.symbol}, Lune fee ${formatUnits(quote.fee.amount, dollar.decimals)} ${dollar.symbol}, ${quote.route}`,
);
// The quote with half a percent more to receive — inside what the market may move — under its old signature.
const [quoted = "", signed = ""] = quote.quoteId.split(".");
const better = { ...JSON.parse(Buffer.from(quoted, "base64url").toString()), bought: String((BigInt(quote.buy.amount) * 1005n) / 1000n) };
const forged = `${Buffer.from(JSON.stringify(better)).toString("base64url")}.${signed}`;
const tricked = await wallet.swap(userId, { quoteId: forged, idempotencyKey: "swap-0" }).then(
  () => true,
  () => false,
);
check(!tricked && (await wallet.getAllowance(userId))?.remaining === dollars("40").amount, "a quote id that was touched up by half a percent is refused, nothing spent");
const bought = await wallet.swap(userId, { quoteId: quote.quoteId, idempotencyKey: "swap-1" });
check(bought.kind === "executed" && bought.tx.status === "confirmed", `buy inside the limit: one transaction, signed by the AI key → ${bought.kind === "executed" ? bought.tx.explorerUrl : ""}`);
const position = await held();
check(
  position?.amount === quote.buy.amount && (position.valueUsd ?? 0) > 9 && (await wallet.getAllowance(userId))?.remaining === dollars("30").amount,
  `the vault holds the ${formatUnits(quote.buy.amount, sol.decimals)} ${sol.symbol} that was quoted, worth $${position?.valueUsd?.toFixed(2)}; 10 of the allowance went, fee included`,
);
const again = await wallet.swap(userId, { quoteId: quote.quoteId, idempotencyKey: "swap-1" });
check(again.kind === "executed" && again.tx.signature === bought.tx.signature && (await held())?.amount === quote.buy.amount, "the same tool call again swaps nothing more");

const back = await wallet.quoteSwap(userId, { sell: "SOL", buy: dollar.symbol, sellAmount: formatUnits(position.amount, sol.decimals) });
const selling = await wallet.swap(userId, { quoteId: back.quoteId, idempotencyKey: "swap-2" });
check(
  selling.kind === "approval_required" && selling.approval.reason === "selling takes your signature" && selling.approval.simulation?.ok && selling.approval.simulation.changes.length === 2 && (await held())?.amount === quote.buy.amount,
  `selling it back for ${formatUnits(back.buy.amount, dollar.decimals)} ${dollar.symbol}: the AI key may not, the owner is asked`,
);
const none = await wallet.quoteSwap(userId, { sell: "SOL", buy: dollar.symbol, sellAmount: "5" });
const oversold = await wallet.swap(userId, { quoteId: none.quoteId, idempotencyKey: "swap-3" });
check(!none.simulation.ok && oversold.kind === "blocked", "selling more than the wallet holds is refused");

const large = await wallet.quoteSwap(userId, { sell: dollar.symbol, buy: "SOL", sellAmount: "45" });
const waiting = await wallet.swap(userId, { quoteId: large.quoteId, idempotencyKey: "swap-4" });
check(
  waiting.kind === "approval_required" &&
    waiting.approval.reason === "over the daily allowance" &&
    waiting.approval.payload.kind === "swap" &&
    waiting.approval.payload.fee?.amount === fee("45") &&
    waiting.approval.simulation?.ok &&
    waiting.approval.simulation.fees?.lune?.amount === fee("45") &&
    warnings(waiting.approval).includes("exceeds_allowance"),
  `buy over the limit: the owner is asked, and shown Lune's fee of ${formatUnits(fee("45"), dollar.decimals)} ${dollar.symbol}`,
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
process.exit(0);
