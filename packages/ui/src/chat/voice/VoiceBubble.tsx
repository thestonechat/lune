"use client";

import { LoaderCircle, Pause, Play } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { cn } from "../format";

/** "0:07" */
export const formatClock = (ms: number) => {
  const seconds = Math.max(0, Math.round(ms / 1000));
  return `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, "0")}`;
};

/**
 * Bars for a list of 0..1 levels, spread across the width; bars before `progress` (0..1) are drawn as played.
 * `live`: a recording's newest levels, packed to the right as they come in. Scaled, not resized, so it stays cheap.
 */
export function Waveform({ peaks, progress = 1, live = false, className }: { peaks: readonly number[]; progress?: number; live?: boolean; className?: string }) {
  return (
    <span aria-hidden className={cn("flex h-7 min-w-0 items-center overflow-hidden", live ? "justify-end gap-[2px]" : "justify-between", className)}>
      {peaks.map((peak, i) => (
        <span
          key={i}
          className={cn(
            "h-full w-[2px] shrink-0 rounded-full transition-[transform,background-color] duration-150 ease-out motion-reduce:transition-none",
            i / peaks.length < progress ? "bg-ink" : "bg-ink/30",
          )}
          style={{ transform: `scaleY(${Math.max(0.14, peak)})` }}
        />
      ))}
    </span>
  );
}

interface VoiceBubbleProps {
  peaks: readonly number[];
  durationMs: number;
  /** Resolves the audio to a playable URL (a local blob right after recording, the stored audio after a reload). */
  source: () => Promise<string>;
  /** What Lune heard. Null while transcribing. */
  transcript: string | null;
  /** Transcribing or sending failed. */
  failure?: { onRetry: () => void; onDiscard: () => void };
  className?: string;
}

/** A sent voice message: play/pause, the waveform filling as it plays, the time, and the transcript under it. */
export function VoiceBubble({ peaks, durationMs, source, transcript, failure, className }: VoiceBubbleProps) {
  const audio = useRef<HTMLAudioElement | null>(null);
  const [state, setState] = useState<"idle" | "loading" | "playing" | "paused" | "error">("idle");
  const [positionMs, setPositionMs] = useState(0);

  useEffect(
    () => () => {
      audio.current?.pause();
      audio.current = null;
    },
    [],
  );

  const toggle = async () => {
    if (state === "playing") return audio.current?.pause();
    if (!audio.current) {
      setState("loading");
      try {
        const el = new Audio(await source());
        el.ontimeupdate = () => setPositionMs(el.currentTime * 1000);
        el.onplay = () => setState("playing");
        el.onpause = () => setState("paused");
        el.onended = () => {
          setState("idle");
          setPositionMs(0);
        };
        audio.current = el;
      } catch {
        return setState("error");
      }
    }
    await audio.current.play().catch(() => setState("error"));
  };

  const active = state === "playing" || state === "paused";
  const Icon = state === "loading" ? LoaderCircle : state === "playing" ? Pause : Play;
  return (
    <div className={cn("flex max-w-[85%] flex-col items-end gap-1", className)}>
      <div className="flex w-64 max-w-full items-center gap-2.5 rounded-[20px] rounded-br-md bg-accent-soft py-2 pr-3.5 pl-2">
        <button
          type="button"
          onClick={() => void toggle()}
          aria-label={state === "playing" ? "Pause voice message" : "Play voice message"}
          className="inline-flex size-9 shrink-0 items-center justify-center rounded-full bg-accent text-bg transition-[scale] active:scale-95"
        >
          <Icon className={cn("size-4", state === "loading" ? "animate-spin" : state !== "playing" && "translate-x-px fill-current")} aria-hidden />
        </button>
        <Waveform peaks={peaks} progress={active ? positionMs / durationMs : 1} className="flex-1" />
        <span className="shrink-0 font-mono text-[12px] text-muted tabular-nums">{formatClock(active ? durationMs - positionMs : durationMs)}</span>
      </div>
      {state === "error" && <p className="px-1 text-[12px] text-danger">Couldn&apos;t play this message.</p>}
      {failure ? (
        <p className="flex items-center gap-3 px-1 text-[13px]">
          <span className="text-danger">Couldn&apos;t send</span>
          <button type="button" onClick={failure.onRetry} className="font-medium text-accent hover:text-accent-strong">
            Retry
          </button>
          <button type="button" onClick={failure.onDiscard} className="text-muted hover:text-ink">
            Discard
          </button>
        </p>
      ) : (
        <p className={cn("line-clamp-2 px-1 text-right text-[13px] leading-snug text-muted", !transcript && "motion-safe:animate-pulse")} title={transcript ?? undefined}>
          {transcript ?? "Transcribing…"}
        </p>
      )}
    </div>
  );
}
