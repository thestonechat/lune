/**
 * Request limits for endpoints that anyone can call, or that take a code short enough to guess. Counted in the
 * database, in fixed windows of up to a day: the API runs serverless, so requests share no memory.
 *
 *   await rateLimit(`join:create:${clientOf(request)}`, 30, 600);   // the 31st call within ten minutes gets a 429
 */
import { db, rateLimits } from "@lune/db";
import { lt, sql } from "drizzle-orm";
import { ApiFailure } from "./http";
import { sha256 } from "./session";

/** Who is calling when there is no session to go by: the address the platform saw, hashed. */
export const clientOf = (request: Request) =>
  sha256(request.headers.get("x-forwarded-for")?.split(",")[0]?.trim() || "local")
    .toString("base64url")
    .slice(0, 22);

export async function rateLimit(key: string, limit: number, windowSeconds: number, message = "Too many attempts. Wait a few minutes and try again."): Promise<void> {
  const [row] = await db
    .insert(rateLimits)
    .values({ key, windowStart: sql`to_timestamp(floor(extract(epoch from now()) / ${windowSeconds}) * ${windowSeconds})` })
    .onConflictDoUpdate({ target: [rateLimits.key, rateLimits.windowStart], set: { count: sql`${rateLimits.count} + 1` } })
    .returning({ count: rateLimits.count });
  if (!row) throw new Error("Request was not counted");
  // A window just opened: the ones that are long over are swept out, so the table stays small.
  if (row.count === 1) await db.delete(rateLimits).where(lt(rateLimits.windowStart, sql`now() - interval '1 day'`));
  if (row.count > limit) throw new ApiFailure("rate_limited", message);
}
