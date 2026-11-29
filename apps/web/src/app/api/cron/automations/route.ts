import { timingSafeEqual } from "node:crypto";
import { settleApproved } from "@/server/approvals";
import { ApiFailure, route } from "@/server/http";
import { settleUnconfirmed } from "@/server/payments";
import { runDueRules } from "@/server/rule-runner";
import { sha256 } from "@/server/session";
import { keepDriving } from "../../agent/_lib";

/** A pass can send several transactions, each waiting for confirmation; a brief's agent run goes on after the response. */
export const maxDuration = 300;

/**
 * GET /api/cron/automations → { due, runs }. Runs the automation rules that are due (schedule: vercel.json).
 * First it ties up loose ends: transactions and approvals that an earlier request sent off and could not see through.
 * The scheduler — Vercel's, or any other — sends `Authorization: Bearer $CRON_SECRET`. No secret set, no access.
 */
export const GET = route(async (request) => {
  const secret = process.env.CRON_SECRET;
  const given = request.headers.get("authorization") ?? "";
  if (!secret || !timingSafeEqual(sha256(given), sha256(`Bearer ${secret}`))) throw new ApiFailure("unauthorized", "Not allowed");
  // What became of an earlier send decides what a rule may do now, so this comes first. It never stops the rules.
  await Promise.all([settleUnconfirmed(), settleApproved()]).catch((error: unknown) => console.error("[money] settling loose ends failed", error));
  return runDueRules(keepDriving);
});
