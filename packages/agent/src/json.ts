export type JsonValue = string | number | boolean | null | JsonValue[] | { [key: string]: JsonValue };
export type JsonObject = { [key: string]: JsonValue };

/** The one place untyped JSON text enters the program. Throws SyntaxError on invalid JSON. */
export function parseJson(text: string): JsonValue {
  return JSON.parse(text) as JsonValue;
}

export function isJsonObject(value: JsonValue | undefined): value is JsonObject {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

/** Models send `null` for optional arguments they don't use; schemas treat a missing key as "not given". */
export function stripNulls(value: JsonValue): JsonValue {
  if (Array.isArray(value)) return value.map(stripNulls);
  if (!isJsonObject(value)) return value;
  const result: JsonObject = {};
  for (const [key, entry] of Object.entries(value)) {
    if (entry !== null) result[key] = stripNulls(entry);
  }
  return result;
}

export function errorMessage(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

/** The first `limit` characters of a text, never ending on half a surrogate pair (the first half of an emoji). */
export function clip(text: string, limit: number): string {
  const last = text.charCodeAt(limit - 1);
  return text.slice(0, last >= 0xd800 && last <= 0xdbff ? limit - 1 : limit);
}

export function truncate(text: string, limit: number): string {
  if (text.length <= limit) return text;
  const kept = clip(text, limit);
  return `${kept}\n… (truncated, ${text.length - kept.length} more characters)`;
}

/**
 * Text as Postgres can store it, in a text column or inside jsonb: no NUL character, and a surrogate that has lost
 * its other half becomes U+FFFD (what `toWellFormed()` does). Web pages, feeds and models hand us both.
 */
export function storableText(text: string): string {
  return text.replace(/\u0000/g, "").replace(/\p{Cs}/gu, "\uFFFD");
}

/** What goes into a jsonb column (an event's payload, a transcript row), with every string in it, keys included, made storable. */
export function storable<Value>(value: Value): Value;
export function storable(value: unknown): unknown {
  if (typeof value === "string") return storableText(value);
  if (Array.isArray(value)) return value.map((entry: unknown) => storable(entry));
  if (typeof value !== "object" || value === null) return value;
  return Object.fromEntries(Object.entries(value).map(([key, entry]) => [storableText(key), storable(entry)]));
}
