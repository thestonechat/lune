/** Display formatting for the shared cards. Display math only: never feed these numbers back into a transaction. */
import { type BalanceChange, type Counterparty, formatUnits, type Money } from "@lune/core/contracts";

/** Tiny className joiner (no tailwind-merge: keep variants non-overlapping instead). */
export const cn = (...parts: (string | false | null | undefined)[]) => parts.filter(Boolean).join(" ");

/** Base units → number. */
export const toNumber = (amount: string, decimals: number) => Number(formatUnits(amount, decimals));

/** Dollar-like tokens (tUSD, USDC…) read to the cent. */
const isStable = (symbol: string) => /USD/i.test(symbol);

/** A nonzero amount that would round to zero cents reads "<0.01" (a tiny fee is still a fee). */
const underCent = (value: number, unit = "") => (value !== 0 && Math.abs(value) < 0.01 ? `${value < 0 ? "−" : ""}<${unit}0.01` : null);

/**
 * A token quantity. Dollar-like tokens to the cent ("<0.01" below it); others to 4 decimals, and to 4 significant digits
 * below 1 so small amounts never round away: 1342.18 tUSD → "1,342.18", 0.002 tUSD → "<0.01", 0.2766 SOL → "0.2766",
 * a 0.00001234 tBTC fee → "0.00001234".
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

export const formatMoney = (money: Money) => `${formatQuantity(toNumber(money.amount, money.token.decimals), money.token.symbol)} ${money.token.symbol}`;

/** "+0.2146 SOL" / "−40.00 tUSD": a real minus sign, so the sign never relies on color. */
export function formatDelta(change: BalanceChange) {
  const value = toNumber(change.delta, change.token.decimals);
  return `${value > 0 ? "+" : value < 0 ? "−" : ""}${formatQuantity(Math.abs(value), change.token.symbol)} ${change.token.symbol}`;
}

const usd = new Intl.NumberFormat("en-US", { style: "currency", currency: "USD", minimumFractionDigits: 2, maximumFractionDigits: 2 });
const compactUsd = new Intl.NumberFormat("en-US", { style: "currency", currency: "USD", notation: "compact", maximumFractionDigits: 2 });
const compact = new Intl.NumberFormat("en-US", { notation: "compact", maximumFractionDigits: 1 });

/** Dollars to the cent: "<$0.01" for a nonzero amount below it, "—" (never "$NaN") when a missing price slipped through. */
export const formatUsd = (value: number) => (Number.isFinite(value) ? (underCent(value, "$") ?? usd.format(value)) : "—");
/** Prices below $1 keep three significant digits ($0.0000231). */
export const formatPrice = (value: number) => (!Number.isFinite(value) ? "—" : value >= 1 ? usd.format(value) : `$${value.toPrecision(3)}`);
export const formatCompactUsd = (value: number) => (Number.isFinite(value) ? compactUsd.format(value) : "—");
export const formatCompact = (value: number) => compact.format(value);
export const formatPct = (value: number) => `${value > 0 ? "+" : value < 0 ? "−" : ""}${Math.abs(value).toFixed(1)}%`;

export const shortAddress = (address: string, n = 4) => (address.length <= n * 2 + 1 ? address : `${address.slice(0, n)}…${address.slice(-n)}`);

export const formatTime = (at: string | number) => new Date(at).toLocaleTimeString("en-US", { hour: "numeric", minute: "2-digit" });

/** A moment on a chart that spans `spanMs`: the time of day within a day, with the date beyond ("Nov 21, 3:00 PM"). */
export const formatMoment = (at: number, spanMs: number) =>
  spanMs <= 86_400_000 ? formatTime(at) : new Date(at).toLocaleString("en-US", { month: "short", day: "numeric", hour: "numeric", minute: "2-digit" });

/** "https://www.coindesk.com/x" → "coindesk.com". */
export function hostnameOf(url: string): string {
  try {
    return new URL(url).hostname.replace(/^www\./, "");
  } catch {
    return url;
  }
}

/** Contact name when saved, else the short address. */
export const recipientLabel = (counterparty: Counterparty) => counterparty.name ?? shortAddress(counterparty.address);

export function cadence(seconds: number): string {
  if (seconds === 3_600) return "every hour";
  if (seconds === 86_400) return "every day";
  if (seconds === 604_800) return "every week";
  return seconds % 86_400 === 0 ? `every ${seconds / 86_400} days` : `every ${Math.round(seconds / 3_600)} hours`;
}
