import { cn } from "./cn";

/** Accessible usage bar. Turns warn at 80%, danger at 100%. */
export function Meter({ value, max, label, className }: { value: number; max: number; label: string; className?: string }) {
  const pct = max > 0 ? Math.min(100, (value / max) * 100) : 0;
  const tone = pct >= 100 ? "bg-danger" : pct >= 80 ? "bg-warn" : "bg-accent";
  return (
    <div
      role="meter"
      aria-label={label}
      aria-valuemin={0}
      aria-valuemax={max}
      aria-valuenow={value}
      className={cn("h-2 overflow-hidden rounded-full bg-accent-soft", className)}
    >
      <div className={cn("h-full rounded-full transition-[width] duration-700 ease-out", tone)} style={{ width: `${pct}%` }} />
    </div>
  );
}
