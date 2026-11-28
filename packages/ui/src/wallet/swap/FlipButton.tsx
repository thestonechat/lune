import { ArrowDownUp } from "lucide-react";
import { cn } from "../../chat/format";
import { haptic } from "../hooks";

/**
 * The round button between the two cards. It turns half a circle per flip (a springy CSS transition on `turns`), and
 * sits in a ring of the page background so it looks cut out of the cards.
 */
export function FlipButton({ turns, onFlip, disabled, compact = false }: { turns: number; onFlip: () => void; disabled?: boolean; compact?: boolean }) {
  return (
    <div className={cn("relative z-10 flex justify-center", compact ? "-my-[18px]" : "-my-5")}>
      <button
        type="button"
        onClick={() => {
          haptic();
          onFlip();
        }}
        disabled={disabled}
        aria-label="Switch tokens"
        className={cn(
          "group inline-flex items-center justify-center rounded-full border border-line bg-surface-2 text-ink ring-4 ring-bg transition-[border-color,transform] duration-150 hover:border-accent-deep active:scale-90 disabled:text-muted motion-reduce:active:scale-100",
          compact ? "size-9" : "size-10",
        )}
      >
        <ArrowDownUp
          aria-hidden
          className="size-[18px] transition-transform duration-500 ease-[cubic-bezier(0.34,1.56,0.64,1)]"
          style={{ transform: `rotate(${turns * 180}deg)` }}
        />
      </button>
    </div>
  );
}
