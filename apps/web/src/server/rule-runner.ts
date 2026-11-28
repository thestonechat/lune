/**
 * The rule runner: carries out the automation rules that are due. Called on a schedule (GET /api/cron/automations),
 * with nobody watching — so it acts only as the AI key may: inside the on-chain allowance, paying saved contacts
 * only. What it cannot do is recorded as a skipped run; a sale, which only an owner can sign, is put to them.
 * A brief moves nothing: the agent is asked to write it into the user's chat.
 *
 * A rule runs at most once per period: the run is recorded first, under (rule, period), and only its writer acts.
 */
import { sendRuleMessage, type ActionOutcome } from "@lune/agent";
import { formatUnits, parseUnits, ruleParamsSchema, type RuleParams, type RuleRun } from "@lune/core/contracts";
import { getBalance } from "@lune/core/solana";
import { automationRules, automationRuns, db } from "@lune/db";
import { and, asc, eq, lte, sql } from "drizzle-orm";
import { briefTask } from "./brief";
import { ApiFailure, fromNow } from "./http";
import { getPrices } from "./market";
import { findSent, payAsAgent, type Origin } from "./payments";
import { nextRunAt } from "./schedule";
import { quoteTrade, type Trade } from "./swaps";
import { settleTrade } from "./trading";
import { chain, defaultToken, loadWallet, priceMint, tokenByMint } from "./wallet";

const BATCH = 20;
/** A pass stops starting rules after this long (the route may run for 300 s, and one rule can take a minute to confirm). */
const PASS_BUDGET_MS = 200_000;
/** A price rule that has not triggered is looked at again on the next pass. */
const PRICE_CHECK_SECONDS = 60;
const UNATTENDED: Origin = { agentRunId: null, unattended: true };

type RuleRow = typeof automationRules.$inferSelect;
type Result = Pick<RuleRun, "status" | "summary">;
/** Told about a conversation the agent now has something to do in: whoever runs the pass keeps it driven. */
type Wake = (conversationId: string) => void;

const show = (token: { decimals: number; symbol: string }, amount: bigint | string) => `${formatUnits(amount, token.decimals)} ${token.symbol}`;
const sold = (trade: Trade) => show(trade.sell, trade.sold);
const bought = (trade: Trade) => show(trade.buy, trade.bought);

/** The market price of a token, in USD: that of the mainnet token it stands for. */
async function priceOf(mint: string): Promise<number | undefined> {
  const market = priceMint(await tokenByMint(mint));
  return market ? (await getPrices([market])).get(market)?.usd : undefined;
}

/** Whether a price rule's condition holds now. An unknown price never triggers it. */
async function triggered(params: Extract<RuleParams, { kind: "price_trigger" }>): Promise<boolean> {
  const price = await priceOf(params.token.mint);
  return price !== undefined && (params.when === "above" ? price >= params.priceUsd : price <= params.priceUsd);
}

/** Does what a rule that moves money says, once. Returns what happened and how to say it when it worked. */
async function act(rule: RuleRow, params: Exclude<RuleParams, { kind: "brief" }>, idempotencyKey: string): Promise<{ outcome: ActionOutcome; done: string }> {
  if (params.kind === "recurring_pay") {
    const outcome = await payAsAgent(rule.userId, { to: params.to, amount: params.amount, memo: params.memo, idempotencyKey }, UNATTENDED);
    return { outcome, done: `Paid ${show(params.amount.token, params.amount.amount)} to ${params.to.name ?? params.to.address}` };
  }
  const [dollar, token] = await Promise.all([defaultToken(), tokenByMint(params.kind === "dca" ? params.buy.mint : params.token.mint)]);
  const spend = BigInt(params.spend.amount);
  if (params.kind === "dca" || params.side === "buy") {
    const trade = await quoteTrade(dollar, token, spend);
    return { outcome: await settleTrade(rule.userId, trade, idempotencyKey, UNATTENDED), done: `Bought ${bought(trade)} for ${sold(trade)}` };
  }
  // Sell `spend` dollars' worth at the current price — or everything held when that is worth less.
  const [price, held] = await Promise.all([priceOf(token.mint), getBalance(chain(), (await loadWallet(rule.userId)).vaultAddress, token.mint)]);
  if (price === undefined || held <= 0n) throw new ApiFailure("conflict", `There is no ${token.symbol} to sell.`);
  const worth = parseUnits((Number(formatUnits(spend, dollar.decimals)) / price).toFixed(token.decimals), token.decimals);
  const trade = await quoteTrade(token, dollar, worth < held ? worth : held);
  return { outcome: await settleTrade(rule.userId, trade, idempotencyKey, UNATTENDED), done: `Sold ${sold(trade)} for ${bought(trade)}` };
}

async function run(rule: RuleRow, params: RuleParams, idempotencyKey: string, wake: Wake): Promise<Result> {
  try {
    if (params.kind === "brief") {
      // Stored once per period, as a message from the rule. If the user has a run going, that run takes it in turn.
      const { conversationId } = await sendRuleMessage(rule.userId, { rule: rule.name, text: await briefTask(rule.userId, rule.name), key: idempotencyKey });
      wake(conversationId);
      return { status: "ok", summary: "Asked Lune to write your brief in the chat" };
    }
    const { outcome, done } = await act(rule, params, idempotencyKey);
    if (outcome.kind === "blocked") return { status: "skipped", summary: outcome.blocked.message };
    if (outcome.kind === "approval_required") return { status: "skipped", summary: "Needs your signature. The request is waiting for you." };
    return outcome.tx.status === "confirmed" ? { status: "ok", summary: done } : { status: "failed", summary: outcome.tx.error ?? "The network refused it." };
  } catch (error) {
    if (error instanceof ApiFailure) return { status: "skipped", summary: error.message };
    console.error(`Rule ${rule.id} failed`, error);
    return { status: "failed", summary: "Something went wrong. It will try again next time." };
  }
}

/** One due rule: claim its period, move it on the schedule, then act. Null when there was nothing to do. */
async function runRule(rule: RuleRow, wake: Wake): Promise<Result | null> {
  const params = ruleParamsSchema.parse(rule.params);
  const slot = rule.nextRunAt;
  if (!slot) return null;
  if (params.kind === "price_trigger" && !(await triggered(params))) {
    await db.update(automationRules).set({ nextRunAt: fromNow(PRICE_CHECK_SECONDS) }).where(and(eq(automationRules.id, rule.id), eq(automationRules.status, "active")));
    return null;
  }
  // A scheduled rule's period is the slot it was due in; a price rule has one period: it triggers once and ends.
  const periodKey = params.kind === "price_trigger" ? "triggered" : new Date(slot).toISOString();
  const [claimed] = await db
    .insert(automationRuns)
    .values({ ruleId: rule.id, userId: rule.userId, periodKey, status: "failed", summary: "Did not finish." })
    .onConflictDoNothing()
    .returning({ id: automationRuns.id });

  // Moved on before acting, and whether or not the period was ours: a crash mid-run must not leave the rule due forever.
  await db
    .update(automationRules)
    .set(params.kind === "price_trigger" ? { status: "ended", nextRunAt: null } : { nextRunAt: nextRunAt(rule.userId, params, slot) })
    .where(and(eq(automationRules.id, rule.id), eq(automationRules.status, "active"), eq(automationRules.nextRunAt, slot)));
  if (!claimed) return null;

  const idempotencyKey = `rule:${rule.id}:${periodKey}`;
  const result = await run(rule, params, idempotencyKey, wake);
  const sent = await findSent(rule.userId, idempotencyKey);
  await db.update(automationRuns).set({ ...result, transactionId: sent?.id ?? null }).where(eq(automationRuns.id, claimed.id));
  await db.update(automationRules).set({ lastRunAt: sql`now()`, runCount: sql`${automationRules.runCount} + 1` }).where(eq(automationRules.id, rule.id));
  return result;
}

/**
 * Runs every rule that is due, oldest first. Safe to call as often as you like, and from several places at once.
 * `wake` is called for each conversation a rule left the agent something to do in.
 */
export async function runDueRules(wake: Wake): Promise<{ due: number; runs: (Result & { ruleId: string })[] }> {
  const due = await db
    .select()
    .from(automationRules)
    .where(and(eq(automationRules.status, "active"), lte(automationRules.nextRunAt, sql`now()`)))
    .orderBy(asc(automationRules.nextRunAt))
    .limit(BATCH);
  const runs: (Result & { ruleId: string })[] = [];
  const started = Date.now();
  // One at a time: two rules of one wallet share its allowance and its AI key. What is left stays due for the next pass.
  for (const rule of due) {
    if (Date.now() - started > PASS_BUDGET_MS) break;
    const result = await runRule(rule, wake).catch((error: unknown) => {
      console.error(`Rule ${rule.id} could not be run`, error);
      return null;
    });
    if (result) runs.push({ ruleId: rule.id, ...result });
  }
  return { due: due.length, runs };
}
