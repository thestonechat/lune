import { useMemo } from 'react';
import { encode } from 'uqr';
import { cn } from './cn';

/** QR as crisp SVG modules. Always dark-on-light (day-theme ink on day-theme bg) so every phone camera reads it. */
export function QrCode({ value, className, label }: { value: string; className?: string; label: string }) {
  const { size, path } = useMemo(() => {
    const { data, size } = encode(value, { ecc: 'M', border: 2 });
    let d = '';
    data.forEach((row, y) => row.forEach((on, x) => on && (d += `M${x} ${y}h1v1h-1z`)));
    return { size, path: d };
  }, [value]);
  return (
    <svg viewBox={`0 0 ${size} ${size}`} className={cn('block', className)} role="img" aria-label={label} shapeRendering="crispEdges">
      <rect width={size} height={size} fill="#f3f6fa" />
      <path d={path} fill="#0f1a2b" />
    </svg>
  );
}
