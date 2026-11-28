import { timingSafeEqual } from "node:crypto";
import { ApiFailure, route } from "@/server/http";
import { runDueRules } from "@/server/rule-runner";
import { sha256 } from "@/server/session";
import { keepDriving } from "../../agent/_lib";

/** A pass can send several transactions, each waiting for confirmation; a brief's agent run goes on after the response. */
export const maxDuration = 300;

/**
 * GET /api/cron/automations → { due, runs }. Runs the automation rules that are due (schedule: vercel.json).
 * The scheduler — Vercel's, or any other — sends `Authorization: Bearer $CRON_SECRET`. No secret set, no access.
 */
export const GET = route(async (request) => {
  const secret = process.env.CRON_SECRET;
  const given = request.headers.get("authorization") ?? "";
  if (!secret || !timingSafeEqual(sha256(given), sha256(`Bearer ${secret}`))) throw new ApiFailure("unauthorized", "Not allowed");
  return runDueRules(keepDriving);
});
