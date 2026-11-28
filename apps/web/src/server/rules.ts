/**
 * Automation rules (DCA, price trigger, recurring payment, daily brief). A rule starts with an owner-confirmed
 * `create_rule` approval (approval-effects.ts); its runs are signed by the AI key, inside the on-chain allowance.
 */
import { ruleParamsSchema, type Approval, type Rule, type RuleParams, type RuleRun } from "@lune/core/contracts";
import { explorerUrl } from "@lune/core/solana";
import { automationRules, automationRuns, db, tokens, transactions } from "@lune/db";
import { and, desc, eq } from "drizzle-orm";
import { findApprovalRequest, requestApprovalOnce } from "./approvals";
import { ApiFailure, iso, isoOrNull } from "./http";
import { savedContact } from "./payments";
import { resumedRunAt } from "./schedule";
import { tradable } from "./swaps";
import { chain, defaultToken, loadWallet } from "./wallet";

const toRule = (row: typeof automationRules.$inferSelect): Rule => ({
  id: row.id,
  name: row.name,
  status: row.status,
  params: ruleParamsSchema.parse(row.params),
  nextRunAt: row.status === "active" ? isoOrNull(row.nextRunAt) : null,
  lastRunAt: isoOrNull(row.lastRunAt),
  runCount: row.runCount,
  createdAt: iso(row.createdAt),
});

export async function listRules(userId: string): Promise<Rule[]> {
  const rows = await db.select().from(automationRules).where(eq(automationRules.userId, userId)).orderBy(desc(automationRules.createdAt));
  return rows.map(toRule);
}

/** The latest runs of all the user's rules, newest first. */
export async function listRuleRuns(userId: string, limit = 30): Promise<RuleRun[]> {
  const rows = await db
    .select({ run: automationRuns, signature: transactions.signature })
    .from(automationRuns)
    .leftJoin(transactions, eq(automationRuns.transactionId, transactions.id))
    .where(eq(automationRuns.userId, userId))
    .orderBy(desc(automationRuns.createdAt))
    .limit(limit);
  return rows.map(({ run, signature }) => ({
    id: run.id,
    ruleId: run.ruleId,
    at: iso(run.createdAt),
    status: run.status,
    summary: run.summary,
    explorerUrl: signature ? explorerUrl("tx", signature, chain().network) : null,
  }));
}

/** A rule that moves money, in terms the runner can carry out. Refuses one that pays a stranger, or trades an unknown token. */
async function checked(userId: string, params: Exclude<RuleParams, { kind: "brief" }>): Promise<RuleParams> {
  const dollar = await defaultToken();
  const spent = params.kind === "recurring_pay" ? params.amount : params.spend;
  if (spent.token.mint !== dollar.mint || BigInt(spent.amount) <= 0n) throw new ApiFailure("invalid_request", `A rule spends an amount of ${dollar.symbol}, more than zero.`);
  if (params.kind === "recurring_pay") {
    const contact = await savedContact(userId, params.to.address);
    if (!contact) throw new ApiFailure("invalid_request", "A recurring payment can only go to a saved contact, and only the owner can save one, in the app.");
    return { ...params, to: { address: params.to.address, name: contact.name, contactId: contact.id } };
  }
  const traded = params.kind === "dca" ? params.buy : params.token;
  const [known] = await db.select().from(tokens).where(eq(tokens.mint, traded.mint));
  if (!known || !tradable(known) || known.isDefault) throw new ApiFailure("invalid_request", `Lune cannot trade ${traded.symbol}. It trades ${dollar.symbol} against tokens such as SOL.`);
  return params;
}

/**
 * A rule the AI was asked for in chat. It is never created here: this files the `create_rule` approval the owner
 * confirms once. Refuses a rule the runner could not carry out.
 */
export async function requestRule(userId: string, { name, params }: { name: string; params: RuleParams }, origin: { agentRunId: string | null; requestKey: string }): Promise<Approval> {
  const [wallet, filed] = await Promise.all([loadWallet(userId), findApprovalRequest(userId, origin.requestKey)]);
  if (filed) return filed;
  const rule = params.kind === "brief" ? params : await checked(userId, params);
  return requestApprovalOnce({ userId, walletId: wallet.id, payload: { kind: "create_rule", name, params: rule }, reason: "new automation rule", requestedVia: "chat", ...origin });
}

/** Pausing takes a rule off the schedule; resuming puts it back (schedule.ts). */
export async function setRuleStatus(userId: string, id: string, action: "pause" | "resume"): Promise<Rule> {
  const [from, to] = action === "pause" ? (["active", "paused"] as const) : (["paused", "active"] as const);
  const [row] = await db
    .update(automationRules)
    .set(action === "pause" ? { status: to } : { status: to, nextRunAt: resumedRunAt(userId) })
    .where(and(eq(automationRules.id, id), eq(automationRules.userId, userId), eq(automationRules.status, from)))
    .returning();
  if (!row) throw new ApiFailure("conflict", `Only ${from === "active" ? "an active" : "a paused"} rule can be ${action}d`);
  return toRule(row);
}
