import { parseUnits } from '@lune/core/contracts';

/** The agent's daily limit is in tUSD (6 decimals). Users type amounts; the wire wants base units. */
export const ALLOWANCE_DECIMALS = 6;
export const ALLOWANCE_SYMBOL = 'tUSD';
export const ALLOWANCE_PRESETS = ['25', '50', '100'] as const;
export const DEFAULT_ALLOWANCE = '50';
/** Product guardrail: a daily limit bigger than this defeats its purpose. */
const MAX_ALLOWANCE = 10_000;

const NUMBER = new Intl.NumberFormat('en-US', { maximumFractionDigits: 2 });

/** "50 tUSD", "12.5 tUSD", "10,000 tUSD". */
export function formatAllowance(value: number): string {
  return `${NUMBER.format(value)} ${ALLOWANCE_SYMBOL}`;
}

/** Why `text` is not a usable daily limit, or null when it is. */
export function allowanceError(text: string): string | null {
  const trimmed = text.trim();
  if (!trimmed) return 'Enter a daily amount.';
  if (!/^\d+(\.\d{1,2})?$/.test(trimmed)) return 'Use an amount like 40 or 12.50.';
  const value = Number(trimmed);
  if (value <= 0) return 'The amount has to be more than 0.';
  if (value > MAX_ALLOWANCE) return `Keep it at ${formatAllowance(MAX_ALLOWANCE)} a day or less.`;
  return null;
}

/** Valid amount text → base-unit string for `wallet.setup` / `allowance.update`; null when invalid. */
export function allowanceBaseUnits(text: string): string | null {
  return allowanceError(text) ? null : parseUnits(text.trim(), ALLOWANCE_DECIMALS).toString();
}
