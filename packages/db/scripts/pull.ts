/**
 * Introspect DATABASE_URL into src/schema/{schema,relations}.ts.
 * SQL-first: edit supabase/migrations/*.sql, apply (`bun run db:reset`), then `bun run db:pull`.
 */
import { $ } from "bun";
import { readdirSync, rmSync } from "node:fs";

const SCHEMA_DIR = new URL("../src/schema/", import.meta.url).pathname;
const SCHEMA_FILE = `${SCHEMA_DIR}schema.ts`;

// drizzle-kit can't map these; columns.ts provides typed equivalents.
const COLUMN_FOR_TYPE: Record<string, string> = {
  bytea: "bytea",
  solana_address: "solanaAddress",
  solana_signature: "solanaSignature",
  token_amount: "tokenAmount",
};

await $`bunx --bun drizzle-kit pull`;

// Pull also emits a SQL migration + snapshot; migrations live in supabase/, so drop them.
for (const entry of readdirSync(SCHEMA_DIR)) {
  if (entry.endsWith(".sql") || entry === "meta") rmSync(`${SCHEMA_DIR}${entry}`, { recursive: true });
}

let source = await Bun.file(SCHEMA_FILE).text();
const used = new Set<string>();
source = source.replace(
  /\t\/\/ TODO: failed to parse database type '(\w+)'\n\t(\w+): unknown\("(\w+)"\)/g,
  (match, sqlType: string, key: string, column: string) => {
    const fn = COLUMN_FOR_TYPE[sqlType];
    if (!fn) return match;
    used.add(fn);
    return `\t${key}: ${fn}("${column}")`;
  },
);

const leftovers = source.match(/unknown\("\w+"\)/g);
if (leftovers) throw new Error(`Unmapped column types remain: ${leftovers.join(", ")} — add them to columns.ts + COLUMN_FOR_TYPE`);

if (used.size) {
  const importLine = `import { ${[...used].sort().join(", ")} } from "../columns"\n`;
  source = source.replace(/^(import [^\n]+\n)/, (first) => first + importLine);
}
await Bun.write(SCHEMA_FILE, source);
console.log(`schema.ts patched (${used.size ? [...used].join(", ") : "no custom columns"})`);
