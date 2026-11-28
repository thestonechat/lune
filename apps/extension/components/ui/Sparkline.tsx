import { useId } from 'react';
import { cn } from './cn';

interface SparklineProps {
  values: number[];
  /** Line color follows the move: ok up, danger down. */
  trend?: 'up' | 'down' | 'flat';
  className?: string;
  label: string;
}

/** Minimal price line with a soft area fill. Decorative detail; the label carries the meaning for screen readers. */
export function Sparkline({ values, trend = 'flat', className, label }: SparklineProps) {
  const gradient = useId();
  if (values.length < 2) return null;
  const w = 300;
  const h = 72;
  const min = Math.min(...values);
  const max = Math.max(...values);
  const span = max - min || 1;
  const points = values.map((v, i) => [(i / (values.length - 1)) * w, h - 4 - ((v - min) / span) * (h - 8)] as const);
  const line = points.map(([x, y], i) => `${i ? 'L' : 'M'}${x.toFixed(1)} ${y.toFixed(1)}`).join(' ');
  const color = trend === 'up' ? 'text-ok' : trend === 'down' ? 'text-danger' : 'text-accent';
  const [lastX, lastY] = points[points.length - 1]!;
  return (
    <svg viewBox={`0 0 ${w} ${h}`} preserveAspectRatio="none" className={cn('h-[72px] w-full overflow-visible', color, className)} role="img" aria-label={label}>
      <defs>
        <linearGradient id={gradient} x1="0" x2="0" y1="0" y2="1">
          <stop offset="0" stopColor="currentColor" stopOpacity=".22" />
          <stop offset="1" stopColor="currentColor" stopOpacity="0" />
        </linearGradient>
      </defs>
      <path d={`${line} L${w} ${h} L0 ${h} Z`} fill={`url(#${gradient})`} />
      <path d={line} fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinejoin="round" vectorEffect="non-scaling-stroke" />
      <circle cx={lastX} cy={lastY} r="3" fill="currentColor" />
    </svg>
  );
}
