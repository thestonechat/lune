import { drizzle } from "drizzle-orm/postgres-js";
import postgres from "postgres";
import * as schema from "./schema/schema";
import * as relations from "./schema/relations";

export * from "./schema/schema";

const url = process.env.DATABASE_URL;
if (!url) throw new Error("DATABASE_URL is not set");

// Server-only. `prepare: false` is required for Supabase's transaction pooler (port 6543) on Vercel.
// One client per process; reused across hot reloads in dev.
const globalForDb = globalThis as unknown as { luneSql?: postgres.Sql };
const sql = globalForDb.luneSql ?? postgres(url, { prepare: false, max: process.env.NODE_ENV === "production" ? 5 : 10 });
if (process.env.NODE_ENV !== "production") globalForDb.luneSql = sql;

export const db = drizzle(sql, { schema: { ...schema, ...relations }, casing: "snake_case" });
export type Db = typeof db;
