import { useTickNumber } from '@lune/ui/wallet';
import { useEffect, useState } from 'react';
import { splitUsd } from '@/lib/format';
import { cn } from './cn';

const SIZES = { sm: 'text-2xl', md: 'text-[40px]', lg: 'text-[52px]' } as const;

/** A first appearance counts up from 90% of the value (as the PWA's balance does): a gentle settle, not a slot machine. */
const MOUNT_FROM = 0.9;

/** Dollar amount in Instrument Serif with muted cents (PWA's UsdHero). Ticks toward a new value instead of jumping. */
export function AmountDisplay({ usd, size = 'lg', className }: { usd: number; size?: keyof typeof SIZES; className?: string }) {
  const [mounted, setMounted] = useState(false);
  useEffect(() => setMounted(true), []);
  const { whole, cents } = splitUsd(useTickNumber(mounted ? usd : usd * MOUNT_FROM));
  const final = splitUsd(usd);
  if (!Number.isFinite(usd)) return null;
  return (
    <span className={cn('font-display leading-none tracking-[-0.02em] break-words tabular', SIZES[size], className)} aria-label={`${final.whole}.${final.cents}`}>
      <span aria-hidden>{whole}</span>
      <span aria-hidden className="text-muted">.{cents}</span>
    </span>
  );
}

/** Token amount in serif with a mono symbol: "40 tUSD" for approvals and widgets. */
export function TokenAmount({ value, symbol, size = 'lg', className }: { value: string; symbol: string; size?: keyof typeof SIZES; className?: string }) {
  return (
    <span className={cn('font-display leading-none tracking-[-0.01em] break-words tabular', SIZES[size], className)}>
      {value}
      <small className="ml-1.5 font-mono text-[15px] tracking-normal text-muted">{symbol}</small>
    </span>
  );
}
