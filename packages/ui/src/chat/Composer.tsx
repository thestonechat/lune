"use client";

import { ArrowUp, Mic, Square, X } from "lucide-react";
import { type FormEvent, type KeyboardEvent, type PointerEvent, type RefObject, useEffect, useId, useLayoutEffect, useRef, useState } from "react";
import { isFinePointer, useDesktopAutoFocus } from "../focus";
import { cn } from "./format";
import { type RecorderError, type VoiceClip, useVoiceRecorder } from "./voice/useVoiceRecorder";
import { formatClock, Waveform } from "./voice/VoiceBubble";

const SIZE = {
  /** PWA: 16px text so iOS doesn't zoom, 44px targets. */
  md: { form: "rounded-[24px] pl-4", text: "min-h-11 py-2.5 text-[16px] leading-6", button: "size-11", icon: "size-5" },
  /** Extension side panel. */
  sm: { form: "rounded-card pl-3.5", text: "min-h-9 py-2 text-[14px] leading-5", button: "size-9", icon: "size-[18px]" },
} as const;

const ERRORS: Record<RecorderError, string> = {
  denied: "Lune can't use the microphone. Allow it in your browser settings.",
  unsupported: "This browser can't record voice messages.",
  "no-mic": "No microphone found.",
  failed: "Couldn't start recording. Try again.",
};

/** Holding the mic this long records push-to-talk: letting go sends. */
const HOLD_MS = 450;
const SLIDE_TO_CANCEL_PX = 80;
/** The button's icons sit stacked; the inactive ones shrink and turn away, so switching modes morphs in place. */
const HIDDEN = "scale-50 -rotate-90 opacity-0";

interface ComposerProps {
  value: string;
  onChange: (text: string) => void;
  /** Lune is working: an empty composer offers Stop; typing turns it into Send (the message joins the run). */
  running: boolean;
  onSend: (text: string) => void;
  onStop: () => void;
  /** A finished voice message. Without it there is no mic. */
  onVoice?: (clip: VoiceClip) => void;
  /** The browser refused the mic without asking (e.g. Chrome's side panel): the app can offer another way to grant it. */
  onMicBlocked?: () => void;
  inputRef?: RefObject<HTMLTextAreaElement | null>;
  placeholder: { idle: string; running: string };
  size?: keyof typeof SIZE;
  /** Focus on mount — desktop only (on a phone a field nobody tapped shouldn't hold focus). */
  autoFocus?: boolean;
  className?: string;
}

/** One input, one button: Stop while Lune works, Send once there's text, the mic when idle; voice records in place. */
export function Composer({ value, onChange, running, onSend, onStop, onVoice, onMicBlocked, inputRef, placeholder, size = "md", autoFocus, className }: ComposerProps) {
  const id = useId();
  const local = useRef<HTMLTextAreaElement>(null);
  const input = inputRef ?? local;
  const recorder = useVoiceRecorder();
  const hold = useRef<{ at: number; x: number } | null>(null);
  const skipClick = useRef(false);
  const [sliding, setSliding] = useState(false);
  /** Bumped per sent message: a fresh textarea, so the sent text isn't in its edit history (iOS Shake to Undo). */
  const [field, setField] = useState(0);
  const refocus = useRef(false);
  const s = SIZE[size];
  const recording = recorder.status !== "idle";
  const hasText = value.trim().length > 0;
  const mode = recording ? "voice" : hasText ? "send" : running ? "stop" : onVoice ? "mic" : "send";

  // Grow with the text (also when it's set from outside, e.g. a suggestion).
  useLayoutEffect(() => {
    const el = input.current;
    if (!el) return;
    el.style.height = "auto";
    el.style.height = `${Math.min(el.scrollHeight, 160)}px`;
  }, [value, input, recording]);

  useEffect(() => {
    if (recorder.error === "denied" && onMicBlocked) onMicBlocked();
  }, [recorder.error, onMicBlocked]);

  useDesktopAutoFocus(input, autoFocus);
  // The fresh textarea keeps the keyboard up if the old one had it (still inside the send tap or Enter).
  useLayoutEffect(() => {
    if (!refocus.current) return;
    refocus.current = false;
    input.current?.focus();
  }, [field, input]);

  const submit = (e?: FormEvent) => {
    e?.preventDefault();
    if (!hasText) return;
    onSend(value);
    onChange("");
    refocus.current = document.activeElement === input.current;
    setField((n) => n + 1);
  };

  const finishVoice = async () => {
    setSliding(false);
    const clip = await recorder.stop();
    if (clip) onVoice?.(clip);
    // Back to typing on desktop; on a phone the keyboard stays down after a voice message.
    if (isFinePointer()) requestAnimationFrame(() => input.current?.focus());
  };

  const cancelVoice = () => {
    hold.current = null;
    setSliding(false);
    recorder.cancel();
  };

  const onKeyDown = (e: KeyboardEvent<HTMLTextAreaElement>) => {
    // keyCode 229 = IME still composing (Safari reports isComposing=false on the confirming Enter).
    if (e.nativeEvent.isComposing || e.keyCode === 229) return;
    if (e.key === "Enter" && !e.shiftKey) submit(e);
    else if (e.key === "Escape" && running) {
      e.preventDefault();
      onStop();
    }
  };

  // Mic: tap to record (tap Send to finish), or hold to talk (release sends, slide left cancels).
  const onPointerDown = (e: PointerEvent<HTMLButtonElement>) => {
    if (mode !== "mic" || e.button !== 0) return;
    e.currentTarget.setPointerCapture(e.pointerId);
    hold.current = { at: Date.now(), x: e.clientX };
    skipClick.current = true;
    void recorder.start();
  };
  const onPointerMove = (e: PointerEvent<HTMLButtonElement>) => {
    if (!hold.current || Date.now() - hold.current.at < HOLD_MS) return;
    setSliding(true);
    if (hold.current.x - e.clientX > SLIDE_TO_CANCEL_PX) cancelVoice();
  };
  const onPointerUp = () => {
    const held = hold.current;
    hold.current = null;
    if (held && Date.now() - held.at >= HOLD_MS) void finishVoice();
  };
  const onClick = () => {
    if (skipClick.current) return void (skipClick.current = false);
    if (mode === "stop") return onStop();
    if (mode === "mic") return void recorder.start();
    if (mode === "voice") return void finishVoice();
  };

  return (
    <div className="grid gap-1.5">
      {recorder.error && !(recorder.error === "denied" && onMicBlocked) && (
        <p role="alert" className="px-2 text-[12px] text-danger">
          {ERRORS[recorder.error]}
        </p>
      )}
      <form
        onSubmit={submit}
        className={cn("flex items-end gap-1.5 border border-line bg-surface p-1.5 transition-colors focus-within:border-accent-deep", s.form, recording && "border-accent-deep", className)}
      >
        {recording ? (
          <div className="flex min-w-0 flex-1 items-center gap-2.5 self-center motion-safe:animate-rise" role="status" aria-label={`Recording, ${formatClock(recorder.elapsedMs)}`}>
            <button type="button" onClick={cancelVoice} aria-label="Cancel voice message" className={cn("-ml-2 inline-flex shrink-0 items-center justify-center rounded-full text-muted hover:bg-surface-2 hover:text-ink", s.button)}>
              <X className={s.icon} aria-hidden />
            </button>
            <span aria-hidden className="size-2 shrink-0 animate-pulse rounded-full bg-danger" />
            <span className="shrink-0 font-mono text-[13px] text-ink tabular-nums">{formatClock(recorder.elapsedMs)}</span>
            {sliding ? (
              <span className="min-w-0 flex-1 truncate text-center text-[13px] text-muted">‹ Slide to cancel</span>
            ) : (
              <Waveform peaks={recorder.levels} live className="flex-1" />
            )}
          </div>
        ) : (
          <>
            <label htmlFor={id} className="sr-only">
              Message Lune
            </label>
            <textarea
              key={field}
              id={id}
              ref={input}
              rows={1}
              value={value}
              onChange={(e) => {
                onChange(e.target.value);
                if (recorder.error) recorder.clearError();
              }}
              onKeyDown={onKeyDown}
              enterKeyHint="send"
              placeholder={running ? placeholder.running : placeholder.idle}
              className={cn("max-h-40 flex-1 resize-none bg-transparent text-ink outline-none placeholder:text-muted focus-visible:outline-none", s.text)}
            />
          </>
        )}
        <button
          type={mode === "send" ? "submit" : "button"}
          disabled={mode === "send" && !hasText}
          onClick={mode === "send" ? undefined : onClick}
          onPointerDown={onPointerDown}
          onPointerMove={onPointerMove}
          onPointerUp={onPointerUp}
          onPointerCancel={cancelVoice}
          aria-label={{ send: running ? "Send, Lune reads it after the current step" : "Send", stop: "Stop Lune", mic: "Record a voice message", voice: "Send voice message" }[mode]}
          title={mode === "stop" ? "Stop (Esc)" : undefined}
          className={cn(
            "inline-flex shrink-0 touch-none items-center justify-center rounded-full transition-[background-color,border-color,color,opacity,scale] select-none active:scale-95 disabled:opacity-40 disabled:active:scale-100 [-webkit-touch-callout:none]",
            s.button,
            mode === "stop" ? "border border-line bg-surface-2 text-ink hover:border-accent-deep" : mode === "mic" ? "text-muted hover:bg-surface-2 hover:text-ink" : "bg-accent text-bg hover:bg-accent-strong",
          )}
        >
          <span className="grid *:col-start-1 *:row-start-1 *:transition-[opacity,scale,rotate] *:duration-200 *:ease-out motion-reduce:*:transition-none">
            <Square className={cn("m-auto size-3.5 fill-current", mode !== "stop" && HIDDEN)} aria-hidden />
            <Mic className={cn(s.icon, mode !== "mic" && HIDDEN)} aria-hidden />
            <ArrowUp className={cn(s.icon, mode !== "send" && mode !== "voice" && HIDDEN)} strokeWidth={2.25} aria-hidden />
          </span>
        </button>
      </form>
    </div>
  );
}
