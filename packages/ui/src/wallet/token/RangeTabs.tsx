import type { HistoryRange } from "@lune/core/contracts";
import { cn } from "../../chat/format";

export const RANGES: { value: HistoryRange; label: string; span: string }[] = [
  { value: "1h", label: "1H", span: "Past hour" },
  { value: "1d", label: "1D", span: "Past day" },
  { value: "1w", label: "1W", span: "Past week" },
  { value: "1m", label: "1M", span: "Past month" },
];

/** The chart's range switch: four even tabs, the selection pill gliding between them. `onIntent` = hover / touch-start (prefetch). */
export function RangeTabs({
  value,
  onChange,
  onIntent,
  compact = false,
  className,
}: {
  value: HistoryRange;
  onChange: (range: HistoryRange) => void;
  onIntent?: (range: HistoryRange) => void;
  compact?: boolean;
  className?: string;
}) {
  const index = Math.max(0, RANGES.findIndex((r) => r.value === value));
  return (
    <div role="tablist" aria-label="Chart range" className={cn("relative grid grid-cols-4", className)}>
      <span
        aria-hidden
        className="absolute inset-y-0 left-0 w-1/4 rounded-full bg-accent-soft transition-transform duration-300 ease-[cubic-bezier(0.2,0.8,0.2,1)] motion-reduce:transition-none"
        style={{ transform: `translateX(${index * 100}%)` }}
      />
      {RANGES.map((r) => (
        <button
          key={r.value}
          type="button"
          role="tab"
          aria-selected={r.value === value}
          onClick={() => onChange(r.value)}
          onPointerEnter={() => onIntent?.(r.value)}
          onTouchStart={() => onIntent?.(r.value)}
          className={cn(
            "relative font-mono font-medium tabular-nums transition-colors duration-200",
            compact ? "h-8 text-[12px]" : "h-9 text-[13px]",
            r.value === value ? "text-ink" : "text-muted hover:text-ink",
          )}
        >
          {r.label}
        </button>
      ))}
    </div>
  );
}
