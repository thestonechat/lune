/**
 * When automation rules are due: what `automation_rules.next_run_at` is set to when a rule starts
 * (approval-effects.ts), after each of its runs (rule-runner.ts) and when it is resumed (rules.ts).
 */
import type { RuleParams } from "@lune/core/contracts";
import { automationRules } from "@lune/db";
import { sql, type SQL } from "drizzle-orm";

/** The next time the user's clock (`users.timezone`) reads `at` ("08:00"). */
const nextTimeOfDay = (userId: string, at: string | SQL): SQL =>
  sql`(select ((((now() at time zone u.timezone) - ${at}::interval)::date + 1) + ${at}::interval) at time zone u.timezone from users u where u.id = ${userId})`;

/** A new rule is due right away: the runner picks it up on its next pass. A brief waits for its time of day. */
export const firstRunAt = (userId: string, params: RuleParams): SQL => (params.kind === "brief" ? nextTimeOfDay(userId, params.at) : sql`now()`);

/**
 * A resumed rule goes back on the schedule where it was: due at the next pass only if its slot went by while it was
 * paused, so pausing and resuming never makes it run twice in one period. A brief waits for its time of day.
 */
export const resumedRunAt = (userId: string): SQL =>
  sql`case when ${automationRules.params}->>'kind' = 'brief' then ${nextTimeOfDay(userId, sql`(${automationRules.params}->>'at')`)} else greatest(${automationRules.nextRunAt}, now()) end`;

/** After a run in `slot`: the first slot after now on the rule's schedule. Slots missed while nothing ran are not made up for. */
export function nextRunAt(userId: string, params: Exclude<RuleParams, { kind: "price_trigger" }>, slot: string): SQL | string {
  if (params.kind === "brief") return nextTimeOfDay(userId, params.at);
  const every = params.everySeconds * 1000;
  const missed = Math.floor(Math.max(0, Date.now() - Date.parse(slot)) / every);
  return new Date(Date.parse(slot) + (missed + 1) * every).toISOString();
}
