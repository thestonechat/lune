/**
 * The rule runner: carries out the automation rules that are due. Called on a schedule (GET /api/cron/automations),
 * with nobody watching — so it acts only as the AI key may: inside the on-chain allowance, paying saved contacts
 * only, selling the tokens its role names. What it cannot do is recorded as a skipped run; the sale of a token only
 * an owner can sell is put to them.
 * A brief moves nothing: the agent is asked to write it into the user's chat.
 *
 * A rule runs at most once per period: the run is recorded first, under (rule, period), and only its writer acts.
 * A scheduled rule's period is the slot it was due in. A price rule acts once: each time its price is reached is an
 * attempt, and it ends with the attempt that acted. An attempt that could not act is made again — a price rule's
 * some minutes later, a scheduled rule's once more on the spot — but never while an earlier one's transaction may
 * still land, and never after one has: that is what keeps a rule from acting twice.
 */
import { sendRuleMessage, type ActionOutcome } from "@lune/agent";
import { formatQuantity, formatUnits, ruleParamsSchema, type RuleParams, type RuleRun } from "@lune/core/contracts";
import { getBalance } from "@lune/core/solana";
import { automationRules, automationRuns, db, transactions } from "@lune/db";
import { and, asc, desc, eq, like, lte, ne, sql } from "drizzle-orm";
import { briefTask } from "./brief";
import { ApiFailure, fromNow } from "./http";
import { payAsAgent, type Origin } from "./payments";
import { nextRunAt } from "./schedule";
import { priceOf, quoteTrade, worthOf, type Trade } from "./swaps";
import { settleTrade } from "./trading";
import { chain, defaultToken, loadWallet, tokenByMint } from "./wallet";

const BATCH = 20;
/** A pass stops starting rules after this long (the route may run for 300 s, and one rule can take a minute to confirm). */
const PASS_BUDGET_MS = 200_000;
/** A price rule that has not triggered is looked at again on the next pass. */
const PRICE_CHECK_SECONDS = 60;
/** A price rule whose price was reached and that could not act tries again after this long, if the price still holds. */
const RETRY_MINUTES = 5;
/** A scheduled rule that failed before anything was sent is tried once more, after this pause. */
const RETRY_PAUSE_MS = 3_000;
const UNATTENDED: Origin = { agentRunId: null, unattended: true };

type RuleRow = typeof automationRules.$inferSelect;
type Result = Pick<RuleRun, "status" | "summary">;
/** `acted`: the rule did what it is for, or put it to the owner. `broke`: it failed for no reason of its own (a network that did not answer), so trying again may well work. */
type Attempt = Result & { acted: boolean; broke: boolean };
/** Told about a conversation the agent now has something to do in: whoever runs the pass keeps it driven. */
type Wake = (conversationId: string) => void;

/** An amount as the app shows it everywhere: "0.1405 tSOL", "10.00 tUSD". */
const show = (token: { decimals: number; symbol: string }, amount: bigint | string) => `${formatQuantity(Number(formatUnits(amount, token.decimals)), token.symbol)} ${token.symbol}`;
const sold = (trade: Trade) => show(trade.sell, trade.sold);
const bought = (trade: Trade) => show(trade.buy, trade.bought);

/** Whether a price rule's condition holds now. An unknown price never triggers it. */
async function triggered(params: Extract<RuleParams, { kind: "price_trigger" }>): Promise<boolean> {
  const price = await priceOf(await tokenByMint(params.token.mint));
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
  const [worth, held] = await Promise.all([worthOf(token, Number(formatUnits(spend, dollar.decimals))), getBalance(chain(), (await loadWallet(rule.userId)).vaultAddress, token.mint)]);
  if (held <= 0n) throw new ApiFailure("conflict", `There is no ${token.symbol} to sell.`);
  const trade = await quoteTrade(token, dollar, worth < held ? worth : held);
  return { outcome: await settleTrade(rule.userId, trade, idempotencyKey, UNATTENDED), done: `Sold ${sold(trade)} for ${bought(trade)}` };
}

async function attempt(rule: RuleRow, params: RuleParams, idempotencyKey: string, wake: Wake): Promise<Attempt> {
  try {
    if (params.kind === "brief") {
      // Stored once per period, as a message from the rule. If the user has a run going, that run takes it in turn.
      const { conversationId } = await sendRuleMessage(rule.userId, { rule: rule.name, text: await briefTask(rule.userId, rule.name), key: idempotencyKey });
      wake(conversationId);
      return { status: "ok", summary: "Asked Lune to write your brief in the chat", acted: true, broke: false };
    }
    const { outcome, done } = await act(rule, params, idempotencyKey);
    if (outcome.kind === "blocked") return { status: "skipped", summary: outcome.blocked.message, acted: false, broke: false };
    if (outcome.kind === "approval_required") return { status: "skipped", summary: "Needs your signature. The request is waiting for you.", acted: true, broke: false };
    if (outcome.tx.status === "confirmed") return { status: "ok", summary: done, acted: true, broke: false };
    return { status: "failed", summary: outcome.tx.error ?? "The network refused it.", acted: false, broke: false };
  } catch (error) {
    if (error instanceof ApiFailure) return { status: "skipped", summary: error.message, acted: false, broke: false };
    console.error(`Rule ${rule.id} failed`, error);
    return { status: "failed", summary: "Something went wrong before this could finish.", acted: false, broke: true };
  }
}

/** The transactions sent under keys that start with `key` (an attempt's own, or all of a rule's attempts), newest first. */
const sentUnder = (userId: string, key: string) =>
  db
    .select({ id: transactions.id, status: transactions.status })
    .from(transactions)
    .where(and(eq(transactions.userId, userId), like(transactions.idempotencyKey, `${key}%`)))
    .orderBy(desc(transactions.createdAt));
type Sent = Awaited<ReturnType<typeof sentUnder>>[number];
/** On its way, as far as anyone knows: nothing may be sent in its place until that is settled. */
const inFlight = (sent: Sent) => sent.status === "building" || sent.status === "submitted";
const wentThrough = (sent: Sent) => sent.status === "confirmed" || sent.status === "finalized";

/** One due rule: claim its period, move it on the schedule, then act. Null when there was nothing to do. */
async function runRule(rule: RuleRow, wake: Wake): Promise<Result | null> {
  const params = ruleParamsSchema.parse(rule.params);
  const slot = rule.nextRunAt;
  if (!slot) return null;
  const once = params.kind === "price_trigger";
  const due = and(eq(automationRules.id, rule.id), eq(automationRules.status, "active"), eq(automationRules.nextRunAt, slot));
  const lookAgain = () => db.update(automationRules).set({ nextRunAt: fromNow(PRICE_CHECK_SECONDS) }).where(due);
  const end = () => db.update(automationRules).set({ status: "ended", nextRunAt: null }).where(and(eq(automationRules.id, rule.id), ne(automationRules.status, "pending_approval")));
  if (once) {
    // What became of the earlier attempts decides whether there is another: one that went through was the rule's one
    // act (its request could not see it confirm, and the schedule settled it since); one still on its way may yet be.
    const earlier = (await triggered(params)) ? await sentUnder(rule.userId, `rule:${rule.id}:triggered`) : null;
    if (earlier?.some(wentThrough)) {
      await end();
      return null;
    }
    if (!earlier || earlier.some(inFlight)) {
      await lookAgain();
      return null;
    }
  }
  const periodKey = once ? `triggered:${new Date(slot).toISOString()}` : new Date(slot).toISOString();
  const [claimed] = await db
    .insert(automationRuns)
    .values({ ruleId: rule.id, userId: rule.userId, periodKey, status: "failed", summary: "Did not finish." })
    .onConflictDoNothing()
    .returning({ id: automationRuns.id });

  // Moved on before acting, and whether or not the period was ours: a crash mid-run must not leave the rule due forever.
  // A price rule stays active for another attempt; it ends below, once this one has acted.
  await db
    .update(automationRules)
    .set({ nextRunAt: once ? fromNow(RETRY_MINUTES * 60) : nextRunAt(rule.userId, params, slot) })
    .where(due);
  if (!claimed) return null;

  const idempotencyKey = `rule:${rule.id}:${periodKey}`;
  let result = await attempt(rule, params, idempotencyKey, wake);
  if (!once && result.broke && (await sentUnder(rule.userId, idempotencyKey)).every((sent) => sent.status === "dropped")) {
    // Nothing was sent, so nothing can happen twice. (A brief is stored once per key: its second try keeps the key.)
    await new Promise((resolve) => setTimeout(resolve, RETRY_PAUSE_MS));
    result = await attempt(rule, params, params.kind === "brief" ? idempotencyKey : `${idempotencyKey}:retry`, wake);
  }
  const [sent] = await sentUnder(rule.userId, idempotencyKey);
  if (once && result.acted) await end();
  // A price rule that did not act, and has nothing on its way, tries again: say so only then.
  const again = once && !result.acted && !(sent && inFlight(sent));
  const summary = again ? `${result.summary} Lune will try again soon if the price is still there.` : result.summary;
  await db.update(automationRuns).set({ status: result.status, summary, transactionId: sent?.id ?? null }).where(eq(automationRuns.id, claimed.id));
  await db.update(automationRules).set({ lastRunAt: sql`now()`, runCount: sql`${automationRules.runCount} + 1` }).where(eq(automationRules.id, rule.id));
  return { status: result.status, summary };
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
