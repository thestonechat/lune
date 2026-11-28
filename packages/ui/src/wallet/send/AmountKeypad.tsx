import { Delete } from "lucide-react";
import { useEffect, useRef } from "react";
import { cn } from "../../chat/format";
import type { KeypadKey } from "../amount";
import { haptic } from "../hooks";

const KEYS: KeypadKey[] = ["1", "2", "3", "4", "5", "6", "7", "8", "9", ".", "0", "back"];
const LONG_PRESS_MS = 450;

/**
 * The phone's amount keypad (no system keyboard): 3×4, a tick of haptics per press, hold backspace to clear.
 * A hardware keyboard works too (digits, ".", Backspace).
 */
export function AmountKeypad({ onKey, onClear }: { onKey: (key: KeypadKey) => void; onClear: () => void }) {
  const hold = useRef<ReturnType<typeof setTimeout>>(undefined);
  const cleared = useRef(false);
  const latest = useRef({ onKey, onClear });
  useEffect(() => {
    latest.current = { onKey, onClear };
  });

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.metaKey || e.ctrlKey || e.altKey || (e.target instanceof HTMLElement && e.target.closest("input, textarea, [role=dialog]"))) return;
      const key = e.key === "Backspace" ? "back" : e.key === "," ? "." : e.key;
      if (!KEYS.includes(key as KeypadKey)) return;
      e.preventDefault();
      latest.current.onKey(key as KeypadKey);
    };
    window.addEventListener("keydown", onKeyDown);
    return () => {
      window.removeEventListener("keydown", onKeyDown);
      clearTimeout(hold.current);
    };
  }, []);

  const startHold = () => {
    cleared.current = false;
    clearTimeout(hold.current);
    hold.current = setTimeout(() => {
      cleared.current = true;
      haptic([10, 30, 10]);
      latest.current.onClear();
    }, LONG_PRESS_MS);
  };
  const endHold = () => clearTimeout(hold.current);

  return (
    <div role="group" aria-label="Amount keypad" className="grid grid-cols-3 gap-1 select-none">
      {KEYS.map((key) => (
        <button
          key={key}
          type="button"
          aria-label={key === "back" ? "Delete (hold to clear)" : key === "." ? "Decimal point" : key}
          onPointerDown={() => {
            haptic(6);
            if (key === "back") startHold();
          }}
          onPointerUp={endHold}
          onPointerLeave={endHold}
          onPointerCancel={endHold}
          onContextMenu={(e) => e.preventDefault()}
          onClick={() => {
            if (key === "back" && cleared.current) return void (cleared.current = false);
            onKey(key);
          }}
          className={cn(
            "flex h-[58px] touch-manipulation items-center justify-center rounded-2xl text-[28px] text-ink tabular-nums",
            "transition-[transform,background-color] duration-100 ease-out active:scale-[0.92] active:bg-surface-2 motion-reduce:active:scale-100",
          )}
        >
          {key === "back" ? <Delete aria-hidden className="size-6 text-muted" strokeWidth={1.75} /> : key === "." ? "." : key}
        </button>
      ))}
    </div>
  );
}
