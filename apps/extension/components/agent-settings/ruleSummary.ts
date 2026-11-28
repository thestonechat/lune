import type { Rule } from '@lune/core/contracts';
import { formatMoney, shortAddress } from '@/lib/format';

const DAY = 86_400;

function every(seconds: number): string {
  if (seconds === DAY) return 'every day';
  if (seconds === 7 * DAY) return 'every week';
  if (seconds % DAY === 0) return `every ${seconds / DAY} days`;
  if (seconds % 3600 === 0) return seconds === 3600 ? 'every hour' : `every ${seconds / 3600} hours`;
  return `every ${Math.round(seconds / 60)} min`;
}

/** "Buy 10 tUSD of SOL every week" — the same wording as the phone app. */
export function ruleSummary({ params: p }: Pick<Rule, 'params'>): string {
  if (p.kind === 'dca') return `Buy ${formatMoney(p.spend)} of ${p.buy.symbol} ${every(p.everySeconds)}`;
  if (p.kind === 'recurring_pay') return `Pay ${p.to.name ?? shortAddress(p.to.address)} ${formatMoney(p.amount)} ${every(p.everySeconds)}`;
  if (p.kind === 'brief') return `Brief me in the chat every day at ${p.at}`;
  return `${p.side === 'buy' ? 'Buy' : 'Sell'} ${formatMoney(p.spend)} of ${p.token.symbol} when ${p.when} $${p.priceUsd}`;
}
