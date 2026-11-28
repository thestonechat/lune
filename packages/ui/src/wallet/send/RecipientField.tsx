import { ClipboardPaste, ScanLine, Search, X } from "lucide-react";
import { useRef } from "react";
import { cn } from "../../chat/format";
import { useDesktopAutoFocus } from "../../focus";
import { haptic } from "../hooks";
import { pressable } from "../primitives";
import { looksLikeAddress } from "./draft";

/**
 * The one field of the recipient step: search contacts or paste an address (mono as soon as it looks like one).
 * Paste reads the clipboard; `onScan` (the phone's QR scanner) shows a scan button.
 */
export function RecipientField({
  value,
  onChange,
  onScan,
  compact = false,
}: {
  value: string;
  onChange: (text: string) => void;
  onScan?: () => void;
  compact?: boolean;
}) {
  const input = useRef<HTMLInputElement>(null);
  useDesktopAutoFocus(input);
  const mono = looksLikeAddress(value);

  const paste = async () => {
    try {
      const text = (await navigator.clipboard.readText()).trim();
      if (!text) return;
      haptic();
      onChange(text);
    } catch {
      // Clipboard denied: the field still takes a normal paste.
      input.current?.focus();
    }
  };

  const clear = () => {
    onChange("");
    input.current?.focus();
  };

  const iconButton = cn("inline-flex shrink-0 items-center justify-center rounded-full text-muted hover:bg-surface hover:text-ink", compact ? "size-8" : "size-10", pressable);

  return (
    <div
      className={cn(
        "flex items-center gap-1 rounded-2xl border border-line bg-surface-2 pr-1.5 pl-3.5 transition-colors focus-within:border-accent-deep",
        compact ? "h-11" : "h-13",
      )}
    >
      <Search aria-hidden className="size-4 shrink-0 text-muted" />
      <input
        ref={input}
        value={value}
        onChange={(e) => onChange(e.target.value)}
        placeholder="Name or address"
        aria-label="Recipient: name or Solana address"
        autoComplete="off"
        autoCorrect="off"
        autoCapitalize="off"
        spellCheck={false}
        enterKeyHint="search"
        className={cn(
          "h-full min-w-0 flex-1 bg-transparent pl-1.5 text-ink outline-none placeholder:text-muted/70",
          mono ? "font-mono tracking-tight" : "font-sans",
          compact ? (mono ? "text-[12px]" : "text-[14px]") : mono ? "text-[14px]" : "text-[16px]",
        )}
      />
      {value ? (
        <button type="button" onClick={clear} aria-label="Clear" className={iconButton}>
          <X aria-hidden className="size-4" />
        </button>
      ) : (
        <button
          type="button"
          onClick={paste}
          className={cn("inline-flex h-8 shrink-0 items-center gap-1.5 rounded-full bg-accent-soft px-3 text-[13px] font-medium text-accent hover:text-accent-strong", pressable)}
        >
          <ClipboardPaste aria-hidden className="size-3.5" />
          Paste
        </button>
      )}
      {onScan && (
        <button type="button" onClick={onScan} aria-label="Scan a QR code" className={iconButton}>
          <ScanLine aria-hidden className="size-[18px]" />
        </button>
      )}
    </div>
  );
}
