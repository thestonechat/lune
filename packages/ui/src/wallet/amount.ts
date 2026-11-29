/**
 * Amount entry: what the user types is a decimal string; what leaves the UI is base units (bigint) via the contracts'
 * `parseUnits` / `formatUnits`. USD entry is converted at the displayed price and floored, so it never asks for more
 * than the number shown.
 */
import { formatUnits, parseUnits } from "@lune/core/contracts";

export type KeypadKey = "0" | "1" | "2" | "3" | "4" | "5" | "6" | "7" | "8" | "9" | "." | "back";
export type AmountUnit = "token" | "usd";

const USD_DECIMALS = 2;
const MAX_WHOLE_DIGITS = 12;

/**
 * Normalizes typed or pasted text into a decimal string with at most `decimals` places ("007" → "7", "." → "0.").
 * Commas are thousands separators ("1,234" from `groupEntry`), except one just typed at the end with no dot yet: that is
 * a comma-locale keyboard's decimal key, so "1," → "1." and "1,5" typed key by key reads 1.5, not 15.
 */
export function cleanAmount(text: string, decimals: number): string {
  const typed = text.trimEnd();
  const decimalComma = typed.endsWith(",") && !typed.includes(".");
  const kept = (decimalComma ? `${typed.slice(0, -1)}.` : typed).replace(/,/g, "").replace(/[^\d.]/g, "");
  const dot = kept.indexOf(".");
  const whole = (dot === -1 ? kept : kept.slice(0, dot)).replace(/^0+(?=\d)/, "").slice(0, MAX_WHOLE_DIGITS);
  if (dot === -1 || decimals === 0) return whole;
  const fraction = kept.slice(dot + 1).replace(/\./g, "").slice(0, decimals);
  return `${whole || "0"}.${fraction}`;
}

/** One keypad press applied to the current entry. */
export function pressKey(current: string, key: KeypadKey, decimals: number): string {
  if (key === "back") return current.slice(0, -1);
  if (key === "." && current.includes(".")) return current;
  return cleanAmount(current + key, decimals);
}

/** Entry text → base units; null while it is empty or not a number yet. */
export function toBaseUnits(text: string, decimals: number): bigint | null {
  const trimmed = text.endsWith(".") ? text.slice(0, -1) : text;
  if (!trimmed) return null;
  try {
    return parseUnits(trimmed, decimals);
  } catch {
    return null;
  }
}

export const unitDecimals = (unit: AmountUnit, tokenDecimals: number) => (unit === "usd" ? USD_DECIMALS : tokenDecimals);

/** What an entry means in token base units, whichever unit it was typed in. */
export function entryToBaseUnits(text: string, unit: AmountUnit, token: { decimals: number }, priceUsd: number | null): bigint | null {
  if (unit === "token") return toBaseUnits(text, token.decimals);
  const usd = Number(text.endsWith(".") ? text.slice(0, -1) : text);
  if (!text || !Number.isFinite(usd) || !priceUsd) return null;
  return usdToBaseUnits(usd, priceUsd, token.decimals);
}

export function usdToBaseUnits(usd: number, priceUsd: number, decimals: number): bigint {
  const places = Math.min(decimals, 9);
  const units = Math.floor((usd / priceUsd) * 10 ** places);
  return BigInt(units) * 10n ** BigInt(decimals - places);
}

/** Dollar value of a base-unit amount; null without a price or when the math isn't a finite number. */
export function baseUnitsToUsd(amount: bigint | string, decimals: number, priceUsd: number | null): number | null {
  if (priceUsd === null) return null;
  const usd = Number(formatUnits(amount, decimals)) * priceUsd;
  return Number.isFinite(usd) ? usd : null;
}

/** Re-expresses an entry in the other unit when the user flips USD ↔ token. */
export function convertEntry(text: string, from: AmountUnit, token: { decimals: number }, priceUsd: number | null): string {
  const base = entryToBaseUnits(text, from, token, priceUsd);
  if (base === null || !priceUsd) return "";
  if (from === "usd") return trimTo(formatUnits(base, token.decimals), Math.min(token.decimals, 6));
  return trimTo(String(Math.floor((baseUnitsToUsd(base, token.decimals, priceUsd) ?? 0) * 100) / 100), USD_DECIMALS);
}

/** Base units → an entry string (Max), capped to a readable number of places. */
export const baseUnitsToEntry = (amount: bigint, decimals: number) => trimTo(formatUnits(amount, decimals), decimals);

function trimTo(decimal: string, places: number): string {
  const [whole = "0", fraction = ""] = decimal.split(".");
  const cut = fraction.slice(0, places).replace(/0+$/, "");
  return cut ? `${whole}.${cut}` : whole;
}

/** "1234.5" → "1,234.5", keeping a trailing dot or zeros while the user is still typing. */
export function groupEntry(text: string): string {
  if (!text) return "0";
  const [whole = "0", fraction] = text.split(".");
  const grouped = Number(whole).toLocaleString("en-US");
  return fraction === undefined ? grouped : `${grouped}.${fraction}`;
}
