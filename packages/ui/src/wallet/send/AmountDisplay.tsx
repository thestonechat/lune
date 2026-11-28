import { ArrowDownUp } from "lucide-react";
import { useEffect, useRef } from "react";
import { cn } from "../../chat/format";
import { useDesktopAutoFocus } from "../../focus";
import { type AmountUnit, groupEntry } from "../amount";
import { haptic } from "../hooks";
import { pressable } from "../primitives";

const reducedMotion = () => window.matchMedia("(prefers-reduced-motion: reduce)").matches;
const SHAKE: Keyframe[] = [{ transform: "translateX(0)" }, { transform: "translateX(-7px)" }, { transform: "translateX(6px)" }, { transform: "translateX(-4px)" }, { transform: "translateX(0)" }];
const BUMP: Keyframe[] = [{ transform: "scale(1)" }, { transform: "scale(1.035)" }, { transform: "scale(1)" }];

/** Big serif amount that shrinks as it grows so it always fits one line. */
function fontSize(chars: number, compact: boolean) {
  const base = compact ? 56 : 76;
  const fits = compact ? 6 : 6.5;
  return Math.max(compact ? 26 : 30, Math.round(chars <= fits ? base : (base * fits) / chars));
}

interface AmountDisplayProps {
  entry: string;
  unit: AmountUnit;
  symbol: string;
  /** The amount in the other unit ("20.00 tUSD" / "$20.00"); null without a price. */
  converted: string | null;
  onToggleUnit?: () => void;
  /** More than the wallet holds: the number turns danger and shakes as it is typed. */
  insufficient: boolean;
  compact?: boolean;
  /** Extension: the amount is a real input (decimal keyboard, Enter continues). Phone: omit and use AmountKeypad. */
  editable?: { onType: (text: string) => void; onEnter: () => void; label: string };
}

/** Send's centered amount, with the USD ⇄ token chip under it. */
export function AmountDisplay({ entry, unit, symbol, converted, onToggleUnit, insufficient, compact = false, editable }: AmountDisplayProps) {
  const box = useRef<HTMLDivElement>(null);
  const field = useRef<HTMLInputElement>(null);
  useDesktopAutoFocus(field, !!editable);
  const previous = useRef(entry);

  useEffect(() => {
    const grew = entry.length > previous.current.length;
    previous.current = entry;
    const node = box.current;
    if (!node || reducedMotion()) return;
    if (insufficient && entry) {
      node.animate(SHAKE, { duration: 340, easing: "cubic-bezier(0.36, 0.07, 0.19, 0.97)" });
      haptic([12, 40, 12]);
    } else if (grew) node.animate(BUMP, { duration: 180, easing: "ease-out" });
  }, [entry, insufficient]);

  const text = entry ? groupEntry(entry) : "";
  const shown = `${unit === "usd" ? "$" : ""}${text || "0"}`;
  const size = fontSize(shown.length + (unit === "token" ? symbol.length * 0.45 : 0), compact);
  const tone = insufficient ? "text-danger" : entry ? "text-ink" : "text-muted/45";

  return (
    <div className="flex flex-col items-center">
      <div ref={box} className={cn("flex max-w-full items-baseline justify-center font-display leading-none tracking-[-0.02em] tabular-nums transition-colors duration-200", tone)} style={{ fontSize: size }}>
        {unit === "usd" && <span>$</span>}
        {editable ? (
          <span className="grid min-w-[0.6em]">
            <span aria-hidden className="invisible col-start-1 row-start-1 whitespace-pre">
              {text || "0"}
            </span>
            <input
              ref={field}
              inputMode="decimal"
              size={1}
              enterKeyHint="next"
              autoComplete="off"
              aria-label={editable.label}
              aria-invalid={insufficient || undefined}
              value={text}
              placeholder="0"
              onChange={(e) => editable.onType(e.target.value)}
              onKeyDown={(e) => {
                if (e.key !== "Enter") return;
                // Else this Enter's keypress lands on whatever the opened sheet focuses.
                e.preventDefault();
                editable.onEnter();
              }}
              className="col-start-1 row-start-1 w-0 min-w-full bg-transparent text-center caret-accent outline-none placeholder:text-muted/45"
            />
          </span>
        ) : (
          <span aria-live="polite" aria-label={`${shown}${unit === "token" ? ` ${symbol}` : ""}`}>
            {text || "0"}
          </span>
        )}
        {unit === "token" && <small className={cn("ml-2 font-mono tracking-normal text-muted", compact ? "text-[14px]" : "text-[17px]")}>{symbol}</small>}
      </div>
      {converted !== null && (
        <button
          type="button"
          onClick={() => {
            haptic();
            onToggleUnit?.();
          }}
          disabled={!onToggleUnit}
          aria-label={`Enter the amount in ${unit === "usd" ? symbol : "dollars"} instead`}
          className={cn(
            "mt-3 inline-flex items-center gap-1.5 rounded-full border border-line bg-surface-2 font-mono text-muted tabular-nums hover:border-accent-deep hover:text-ink",
            compact ? "h-7 px-2.5 text-[12px]" : "h-8 px-3 text-[13px]",
            pressable,
          )}
        >
          <ArrowDownUp aria-hidden className="size-3.5" />
          {converted}
        </button>
      )}
    </div>
  );
}
