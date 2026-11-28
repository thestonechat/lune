import { defineConfig } from "drizzle-kit";

// SQL-first: supabase/migrations/*.sql is the source of truth. This config only INTROSPECTS
// the database into a typed Drizzle schema (`bun run db:pull`). Never `drizzle-kit push/generate`.
export default defineConfig({
  dialect: "postgresql",
  out: "./src/schema",
  schemaFilter: ["public"],
  dbCredentials: { url: process.env.DATABASE_URL! },
  introspect: { casing: "camel" },
});
