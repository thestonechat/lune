import { formatUnits } from "@lune/core/contracts";
import { formatQuantity } from "@lune/ui/wallet";
import type { BalanceChange, Money, Token } from "./api/types";

/** Dollars as everywhere in Lune: to the cent, "<$0.01" below it, "—" when unknown. */
export { formatUsd } from "@lune/ui/wallet";

/** Base-unit string → number, for display math only (never for signing). */
export const toNumber = (amount: string, token: Pick<Token, "decimals">) => Number(formatUnits(amount, token.decimals));

export function formatAmount(value: number, symbol: string) {
  return `${formatQuantity(value, symbol)} ${symbol}`;
}

export const formatMoney = (m: Money) => formatAmount(toNumber(m.amount, m.token), m.token.symbol);

/**
 * A server-written sentence with every "<number> <SYMBOL>" formatted as everywhere else: "Bought 0.140503008 tSOL for
 * 10 tUSD" → "Bought 0.1405 tSOL for 10.00 tUSD". Only token-like symbols (SOL, tSOL, tUSD, BONK…) are touched.
 */
export const formatAmountsIn = (text: string) =>
  text.replace(/\b(\d[\d,]*(?:\.\d+)?) (t?[A-Z][A-Z0-9]{1,9})\b/g, (_, n: string, symbol: string) => formatAmount(Number(n.replaceAll(",", "")), symbol));

/** "+0.2146 SOL" / "−40.00 tUSD" — real minus sign so the sign never relies on color. */
export function formatDelta(change: BalanceChange) {
  const value = toNumber(change.delta, change.token);
  return `${value > 0 ? "+" : value < 0 ? "−" : ""}${formatAmount(Math.abs(value), change.token.symbol)}`;
}

/** "+1.2%" / "−0.4%"; a change that rounds to nothing reads "0.0%", never "−0.0%". */
export function formatPct(n: number) {
  const shown = Math.round(n * 10) / 10;
  return `${shown > 0 ? "+" : shown < 0 ? "−" : ""}${Math.abs(shown).toFixed(1)}%`;
}

export const shortAddress = (a: string, n = 4) => (a.length <= n * 2 + 1 ? a : `${a.slice(0, n)}…${a.slice(-n)}`);

export const explorerTxUrl = (signature: string) => `https://explorer.solana.com/tx/${signature}?cluster=devnet`;
/** "https://www.coindesk.com/x" → "coindesk.com"; null when the URL can't be parsed. */
export function hostnameOf(url: string): string | null {
  try {
    return new URL(url).hostname.replace(/^www\./, "");
  } catch {
    return null;
  }
}

export const explorerAddressUrl = (address: string) => `https://explorer.solana.com/address/${address}?cluster=devnet`;

const rtf = new Intl.RelativeTimeFormat("en", { numeric: "auto" });

export function formatRelative(iso: string, now = Date.now()) {
  const diff = Date.parse(iso) - now;
  const abs = Math.abs(diff);
  if (abs < 45_000) return diff < 0 ? "just now" : "in a moment";
  if (abs < 3_600_000) return rtf.format(Math.round(diff / 60_000), "minute");
  if (abs < 86_400_000) return rtf.format(Math.round(diff / 3_600_000), "hour");
  return rtf.format(Math.round(diff / 86_400_000), "day");
}

export const formatTime = (iso: string) => new Date(iso).toLocaleTimeString("en-US", { hour: "numeric", minute: "2-digit" });

export const formatDateTime = (iso: string) =>
  new Date(iso).toLocaleString("en-US", { month: "short", day: "numeric", hour: "numeric", minute: "2-digit" });

/** "every day" / "every Monday"-ish copy for rule periods. */
export function formatEvery(seconds: number) {
  if (seconds % 604_800 === 0) return seconds === 604_800 ? "every week" : `every ${seconds / 604_800} weeks`;
  if (seconds % 86_400 === 0) return seconds === 86_400 ? "every day" : `every ${seconds / 86_400} days`;
  if (seconds % 3_600 === 0) return seconds === 3_600 ? "every hour" : `every ${seconds / 3_600} hours`;
  return `every ${Math.round(seconds / 60)} min`;
}
