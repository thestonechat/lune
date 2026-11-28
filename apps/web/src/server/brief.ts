/**
 * The daily brief (a `brief` rule): what the agent is told when the rule fires. The facts are the wallet's real
 * state — balance, what the holdings did at market prices, what the rules and the AI did in the last day and may
 * still spend, what waits for the owner, what was blocked — so every number in the brief is the chain's, the
 * market's or ours. The wording, the widgets and the news around them are the agent's.
 */
import type { Money } from "@lune/core/contracts";
import { readActivity } from "./activity";
import { listApprovals } from "./approvals";
import { show } from "./swaps";
import { readAllowance, readOverview } from "./wallet";

const DAY_MS = 86_400_000;
const rounded = (value: number | null) => (value === null ? null : Math.round(value * 100) / 100);
const money = ({ token, amount }: Money) => show(token, BigInt(amount));

export async function briefTask(userId: string, rule: string): Promise<string> {
  const [overview, allowance, waiting, activity] = await Promise.all([readOverview(userId), readAllowance(userId), listApprovals(userId, "pending"), readActivity(userId)]);
  const { token } = overview.balance;
  const recent = activity.items.filter((item) => Date.parse(item.at) >= Date.now() - DAY_MS);
  const settled = recent.filter((item) => item.status === "confirmed");
  const paidByAi = settled.reduce((total, item) => (item.type === "payment" && item.signer === "ai_agent" ? total + BigInt(item.amount.amount) : total), 0n);
  const facts = {
    balance: money(overview.balance),
    portfolioUsd: rounded(overview.portfolio.totalUsd),
    portfolioChange24hPct: rounded(overview.portfolio.change24hPct),
    holdings: overview.portfolio.holdings.map((holding) => ({ holds: money(holding), valueUsd: rounded(holding.valueUsd), change24hPct: rounded(holding.change24hPct) })),
    lastDay: {
      ruleRuns: settled.flatMap((item) => (item.type === "rule_run" ? [item.summary] : [])),
      tradesByAi: settled.flatMap((item) => (item.type === "swap" && item.signer === "ai_agent" ? [`Sold ${money(item.sold)} for ${money(item.bought)}`] : [])),
      paidToContactsByAi: show(token, paidByAi),
      blockedAttempts: recent.filter((item) => item.type === "blocked").length,
    },
    aiAllowance: allowance
      ? { leftToday: show(token, BigInt(allowance.remaining)), perDay: show(token, BigInt(allowance.periodLimit)) }
      : "none approved: the AI cannot spend on its own",
    requestsWaitingForOwner: waiting.length,
  };
  return `[Automated message from the user's rule "${rule}": it is time for their brief. The user did not write this and may not be in the chat; they read your answer the next time they open it.]

Write the brief: greet them, then say in two to four short sentences what their money did since yesterday and what needs them, the most important first. Leave out what did not happen. Use the language they write in. Show their holdings with send_widget (portfolio); if a token they hold moved noticeably, add its price chart and the news behind the move. This is a report: do not pay, swap, or set up or change anything.

The wallet when the rule came due (${new Date().toISOString()}), already checked. Use these numbers as they are:
${JSON.stringify(facts)}`;
}
