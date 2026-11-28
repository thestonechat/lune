import type { z } from "zod";

const DEFAULT_TIMEOUT_MS = 12_000;
/** Some feeds and search pages refuse requests without a browser User-Agent. */
export const BROWSER_USER_AGENT =
  "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36";

export interface FetchOptions {
  timeoutMs?: number;
  headers?: Record<string, string>;
}

export class HttpError extends Error {
  constructor(
    readonly host: string,
    readonly status: number,
    body: string,
  ) {
    super(`${host} answered ${status}: ${body.slice(0, 200)}`);
  }
}

export async function fetchText(url: string, options: FetchOptions = {}): Promise<string> {
  const response = await fetch(url, {
    headers: options.headers,
    signal: AbortSignal.timeout(options.timeoutMs ?? DEFAULT_TIMEOUT_MS),
  });
  const text = await response.text();
  if (!response.ok) throw new HttpError(new URL(url).host, response.status, text);
  return text;
}

/** Fetches JSON and validates it: nothing untyped leaves this function. */
export async function fetchJson<Schema extends z.ZodType>(url: string, schema: Schema, options: FetchOptions = {}): Promise<z.output<Schema>> {
  const text = await fetchText(url, { ...options, headers: { Accept: "application/json", ...options.headers } });
  const parsed: unknown = JSON.parse(text);
  return schema.parse(parsed);
}
