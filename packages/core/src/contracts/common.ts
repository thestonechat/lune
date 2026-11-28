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
