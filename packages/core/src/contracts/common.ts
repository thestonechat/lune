import { z } from "zod";
import { isSolanaAddress, isSolanaSignature, type SolanaAddress, type SolanaSignature } from "../types";

export const solanaAddressSchema = z.custom<SolanaAddress>(
  (value) => typeof value === "string" && isSolanaAddress(value),
  "Invalid Solana address",
);
export const solanaSignatureSchema = z.custom<SolanaSignature>(
  (value) => typeof value === "string" && isSolanaSignature(value),
  "Invalid Solana signature",
);

export const idSchema = z.uuid();

/**
 * Text that somebody typed or a page supplied, as far as it can be stored and shown: no control characters (a NUL
 * byte is one the database refuses outright) and no half of a surrogate pair. `lineSchema` is one line: a name, a
 * label, a memo. `textSchema` may run over several: a chat message, the text around an address.
 */
export const lineSchema = z.string().regex(/^[^\p{Cc}\p{Cs}]*$/u, "Plain text only: no control characters");
export const textSchema = z.string().regex(/^(?:[^\p{Cc}\p{Cs}]|[\n\r\t])*$/u, "Plain text only: no control characters");

/** ISO-8601 UTC, e.g. "2026-11-28T09:30:00.000Z" (`Date.toISOString()`). */
export const timestampSchema = z.iso.datetime();
export const networkSchema = z.enum(["devnet", "mainnet"]);
export type Network = z.infer<typeof networkSchema>;

/**
 * Token amounts on the wire: non-negative integer in the token's BASE UNITS as a decimal string
 * ("20000000" = 20 tUSD at 6 decimals). Never floats, never pre-formatted. Server code converts with
 * `BigInt(amount)` / `amount.toString()`; UIs render with `formatUnits` and read input with `parseUnits`.
 */
export const baseUnitsSchema = z.string().regex(/^\d+$/, "Expected an integer string in base units");
const MAX_TOKEN_AMOUNT = 2n ** 64n - 1n;
/**
 * An amount a request asks to move, or a limit it asks to set: base units, at least 1, and no more than a token
 * amount can be on-chain (a u64). What the server reports back (balances, what is left) stays `baseUnitsSchema`: "0" is an answer.
 */
export const positiveBaseUnitsSchema = z
  .string()
  .refine((value) => /^\d{1,20}$/.test(value) && BigInt(value) >= 1n && BigInt(value) <= MAX_TOKEN_AMOUNT, `Expected base units from 1 to ${MAX_TOKEN_AMOUNT}`);
/** Signed variant, used for balance deltas ("-20000000"). */
export const signedBaseUnitsSchema = z.string().regex(/^-?\d+$/, "Expected a signed integer string in base units");

export const tokenSchema = z.object({
  mint: solanaAddressSchema,
  symbol: z.string(),
  name: z.string(),
  decimals: z.number().int().min(0).max(18),
  /** The token's picture, when it has one. */
  iconUrl: z.url().optional(),
});
export type Token = z.infer<typeof tokenSchema>;

/** An amount that says which token it is in, so any surface can render it without a lookup. */
export const moneySchema = z.object({ token: tokenSchema, amount: baseUnitsSchema });
export type Money = z.infer<typeof moneySchema>;

/** Base units → exact decimal string without trailing zeros: (20500000n, 6) → "20.5". */
export function formatUnits(amount: bigint | string, decimals: number): string {
  const value = BigInt(amount);
  const digits = (value < 0n ? -value : value).toString().padStart(decimals + 1, "0");
  const whole = digits.slice(0, digits.length - decimals);
  const fraction = digits.slice(digits.length - decimals).replace(/0+$/, "");
  return `${value < 0n ? "-" : ""}${whole}${fraction ? `.${fraction}` : ""}`;
}

/** Dollar-like tokens (tUSD, USDC…) read to the cent. */
const isStable = (symbol: string) => /USD/i.test(symbol);

/** A nonzero amount that would round to zero cents reads "<0.01" (a tiny fee is still a fee). */
export const underCent = (value: number, unit = "") => (value !== 0 && Math.abs(value) < 0.01 ? `${value < 0 ? "−" : ""}<${unit}0.01` : null);

/**
 * A token quantity as people read it, in the UI and in the sentences the server writes. Display only: never feed it
 * back into a transaction. Dollar-like tokens to the cent ("<0.01" below it); others to 4 decimals, and to 4
 * significant digits below 1 so small amounts never round away: 1342.18 tUSD → "1,342.18", 0.002 tUSD → "<0.01",
 * 0.2766 SOL → "0.2766", a 0.00001234 tBTC fee → "0.00001234".
 */
export function formatQuantity(value: number, symbol: string) {
  const stable = isStable(symbol);
  if (stable) return underCent(value) ?? value.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  const abs = Math.abs(value);
  const fixed = value.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 4 });
  if (abs === 0 || abs >= 1) return fixed;
  const significant = value.toLocaleString("en-US", { maximumSignificantDigits: 4 });
  return /\.\d{2}/.test(significant) ? significant : fixed;
}

/** Decimal string → base units: ("20.5", 6) → 20500000n. Throws on malformed input or too many decimals. */
export function parseUnits(text: string, decimals: number): bigint {
  const match = /^(\d+)(?:\.(\d+))?$/.exec(text.trim());
  const fraction = match?.[2] ?? "";
  if (!match?.[1] || fraction.length > decimals) throw new Error(`Invalid amount: ${text}`);
  return BigInt(match[1] + fraction.padEnd(decimals, "0"));
}

/** Every non-2xx API response. */
export const apiErrorSchema = z.object({
  error: z.object({
    code: z.enum(["unauthorized", "forbidden", "not_found", "invalid_request", "conflict", "expired", "rate_limited", "internal"]),
    message: z.string(),
  }),
});
export type ApiError = z.infer<typeof apiErrorSchema>;
