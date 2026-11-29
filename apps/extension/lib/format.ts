import { formatUnits } from '@lune/core/contracts';
import { formatQuantity } from '@lune/ui/wallet';

const usd = new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD', minimumFractionDigits: 2, maximumFractionDigits: 2 });
const relative = new Intl.RelativeTimeFormat('en', { numeric: 'auto' });

/** Dollars as everywhere in Lune: to the cent, "<$0.01" below it, "—" when unknown. */
export { formatUsd } from '@lune/ui/wallet';

/** Splits a dollar amount so the cents can be typeset smaller next to the serif whole part. */
export function splitUsd(value: number): { whole: string; cents: string } {
  const [whole = '$0', cents = '00'] = usd.format(value).split('.');
  return { whole, cents };
}

/** "+1.2%" / "−0.4%"; a change that rounds to nothing reads "0.0%", never "−0.0%". */
export function formatPct(value: number, { signed = true } = {}): string {
  const shown = Math.round(value * 10) / 10;
  const sign = signed && shown > 0 ? '+' : shown < 0 ? '−' : '';
  return `${sign}${Math.abs(shown).toFixed(1)}%`;
}

export function shortAddress(address: string, chars = 4): string {
  return address.length <= chars * 2 + 1 ? address : `${address.slice(0, chars)}…${address.slice(-chars)}`;
}

export function formatRelativeTime(iso: string, now = Date.now()): string {
  const seconds = Math.round((new Date(iso).getTime() - now) / 1000);
  const abs = Math.abs(seconds);
  if (abs < 45) return 'just now';
  if (abs < 3600) return relative.format(Math.round(seconds / 60), 'minute');
  if (abs < 86_400) return relative.format(Math.round(seconds / 3600), 'hour');
  return relative.format(Math.round(seconds / 86_400), 'day');
}

export function formatDate(iso: string): string {
  return new Date(iso).toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' });
}

export function formatCountdown(ms: number): string {
  const total = Math.max(0, Math.ceil(ms / 1000));
  return `${Math.floor(total / 60)}:${String(total % 60).padStart(2, '0')}`;
}

// ── Base-unit amounts (contracts send integer strings), formatted as in the web app and the shared cards ──

interface AmountLike {
  token: { symbol: string; decimals: number };
}

/**
 * "20.00 tUSD", "−40.00 tUSD", "+0.2123 SOL", "0.00001234 tBTC" (shared `formatQuantity`: small amounts never read "0").
 * `signed` adds + for positive deltas.
 */
export function formatMoney(money: AmountLike & { amount: string }, { signed = false } = {}): string {
  const value = Number(formatUnits(money.amount, money.token.decimals));
  const sign = value < 0 ? '−' : signed && value > 0 ? '+' : '';
  return `${sign}${formatQuantity(Math.abs(value), money.token.symbol)} ${money.token.symbol}`;
}

/** Signed balance delta from a simulation: { token, delta: "-40000000" } → "−40.00 tUSD". */
export function formatDelta(change: AmountLike & { delta: string }): string {
  return formatMoney({ token: change.token, amount: change.delta }, { signed: true });
}
