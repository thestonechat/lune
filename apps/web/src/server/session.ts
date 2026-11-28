/**
 * Bearer sessions. The client keeps the raw token; the database only has its SHA-256.
 * A session identifies the user — it never authorizes moving funds (that takes an owner key or the capped AI key).
 *
 *   const session = await requireSession(request);   // throws 401 → use inside `route(...)`
 */
import { createHash, randomBytes } from "node:crypto";
import { TIMEZONE_HEADER, type Session, type SessionKind, type SessionToken } from "@lune/core/contracts";
import { db, sessions, users } from "@lune/db";
import { and, desc, eq, gt, isNull, or, sql } from "drizzle-orm";
import { ApiFailure, iso, isoOrNull } from "./http";

export const sha256 = (value: string | Uint8Array) => createHash("sha256").update(value).digest();
/** A one-time secret (session token, pairing code, claim token): 32 random bytes, base64url. */
export const newSecret = () => randomBytes(32).toString("base64url");

export type SessionContext = { sessionId: string; userId: string; kind: SessionKind };

const toSession = (row: typeof sessions.$inferSelect): Session => ({
  id: row.id,
  kind: row.kind,
  label: row.label,
  createdAt: iso(row.createdAt),
  lastUsedAt: isoOrNull(row.lastUsedAt),
  expiresAt: isoOrNull(row.expiresAt),
});

const live = and(isNull(sessions.revokedAt), or(isNull(sessions.expiresAt), gt(sessions.expiresAt, sql`now()`)));

/**
 * The clock the user lives by, as the device opening a session reports it: daily rules and the agent's sense of time
 * run on `users.timezone`. Kept only when it is an IANA zone that both this runtime and Postgres know; with anything
 * else the user keeps the zone they had, Asia/Tbilisi (the column's default) to begin with.
 */
async function rememberTimezone(userId: string, zone: string | null | undefined): Promise<void> {
  if (!zone) return;
  try {
    new Intl.DateTimeFormat("en", { timeZone: zone });
  } catch {
    return;
  }
  await db
    .update(users)
    .set({ timezone: zone })
    .where(and(eq(users.id, userId), sql`exists (select 1 from pg_timezone_names where name = ${zone})`));
}

/** Every way in ends here: onboarding, signing in with a device key or a passkey, a new device joining. */
export async function createSession(userId: string, kind: SessionKind, label: string | null, request?: Request): Promise<SessionToken> {
  const token = newSecret();
  const [row] = await db
    .insert(sessions)
    .values({ userId, kind, label, tokenHash: sha256(token), userAgent: request?.headers.get("user-agent") })
    .returning();
  if (!row) throw new Error("Session was not created");
  await rememberTimezone(userId, request?.headers.get(TIMEZONE_HEADER));
  return { token, session: toSession(row) };
}

export async function requireSession(request: Request): Promise<SessionContext> {
  const token = /^Bearer (.+)$/.exec(request.headers.get("authorization") ?? "")?.[1];
  if (!token) throw new ApiFailure("unauthorized", "Sign in first");
  const [row] = await db
    .update(sessions)
    .set({ lastUsedAt: sql`now()` })
    .where(and(eq(sessions.tokenHash, sha256(token)), live))
    .returning({ sessionId: sessions.id, userId: sessions.userId, kind: sessions.kind });
  if (!row) throw new ApiFailure("unauthorized", "This session has ended — sign in again");
  return row;
}

/**
 * For anything that changes who the AI may pay or what it may spend: only the owner's own app or extension may ask,
 * never a key handed to an assistant (`siri`).
 */
export function ownerSurface(session: SessionContext): "web" | "extension" {
  if (session.kind === "siri") throw new ApiFailure("forbidden", "Open Lune to do this");
  return session.kind;
}

export async function listSessions(userId: string): Promise<Session[]> {
  const rows = await db.select().from(sessions).where(and(eq(sessions.userId, userId), live)).orderBy(desc(sessions.createdAt));
  return rows.map(toSession);
}

export async function revokeSession(userId: string, id: string): Promise<void> {
  const revoked = await db
    .update(sessions)
    .set({ revokedAt: sql`now()` })
    .where(and(eq(sessions.id, id), eq(sessions.userId, userId), isNull(sessions.revokedAt)))
    .returning({ id: sessions.id });
  if (!revoked.length) throw new ApiFailure("not_found", "No such session");
}
