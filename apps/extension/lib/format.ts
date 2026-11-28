const usd = new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD', minimumFractionDigits: 2, maximumFractionDigits: 2 });
const relative = new Intl.RelativeTimeFormat('en', { numeric: 'auto' });

/** Dollars as everywhere in Lune: to the cent, "<$0.01" below it, "—" when unknown. */
export { formatUsd } from '@lune/ui/wallet';

/** Splits a dollar amount so the cents can be typeset smaller next to the serif whole part. */
export function splitUsd(value: number): { whole: string; cents: string } {
  const [whole = '$0', cents = '00'] = usd.format(value).split('.');
  return { whole, cents };
}

export function formatPct(value: number, { signed = true } = {}): string {
  const sign = signed && value > 0 ? '+' : value < 0 ? '−' : '';
  return `${sign}${Math.abs(value).toFixed(1)}%`;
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

// ── Base-unit amounts (contracts send integer strings; see formatUnits in @lune/core/contracts) ──

interface AmountLike {
  token: { symbol: string; decimals: number };
}

/** Human amount from base units: ("1000000000", 6) → "1,000"; trims to `maxDecimals` (stablecoins 2, others 4). */
export function formatBaseUnits(amount: string | bigint, decimals: number, maxDecimals = decimals <= 6 ? 2 : 4): string {
  const value = BigInt(amount);
  const abs = value < 0n ? -value : value;
  const scale = 10n ** BigInt(decimals);
  const whole = abs / scale;
  const fraction = (abs % scale).toString().padStart(decimals, '0').slice(0, maxDecimals).replace(/0+$/, '');
  return `${new Intl.NumberFormat('en-US').format(whole)}${fraction ? `.${fraction}` : ''}`;
}

/** "20 tUSD", "−40 tUSD", "+0.2123 SOL". `signed` adds + for positive deltas. */
export function formatMoney(money: AmountLike & { amount: string }, { signed = false } = {}): string {
  const negative = money.amount.startsWith('-');
  const sign = negative ? '−' : signed ? '+' : '';
  return `${sign}${formatBaseUnits(negative ? money.amount.slice(1) : money.amount, money.token.decimals)} ${money.token.symbol}`;
}

/** Signed balance delta from a simulation: { token, delta: "-40000000" } → "−40 tUSD". */
export function formatDelta(change: AmountLike & { delta: string }): string {
  return formatMoney({ token: change.token, amount: change.delta }, { signed: true });
}

/** Base units → JS number for display math only (meters, charts). Never for money logic. */
export function toNumber(amount: string, decimals: number): number {
  return Number(amount) / 10 ** decimals;
}
