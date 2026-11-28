"use client";

import { useCallback, useEffect, useRef, useState } from "react";

/** A finished recording: the audio plus what the bubble needs to draw it without decoding. */
export interface VoiceClip {
  blob: Blob;
  mimeType: string;
  durationMs: number;
  /** Loudness over the clip, PEAK_COUNT values in 0..1 (loudest = 1). */
  peaks: number[];
}

export type RecorderError = "denied" | "unsupported" | "no-mic" | "failed";
export type RecorderStatus = "idle" | "starting" | "recording";

export const PEAK_COUNT = 40;
/** Shorter than this is a slip of the finger, not a message. */
const MIN_DURATION_MS = 500;
const LIVE_BARS = 48;
/** ~33 samples a second, so even a 1–2 s clip has more samples than peaks (no doubled bars). */
const SAMPLE_MS = 30;
/** Chrome records webm/opus, iOS Safari mp4/aac. */
const MIME_TYPES = ["audio/webm;codecs=opus", "audio/webm", "audio/mp4", "audio/ogg;codecs=opus"];

/** Max-pools a loudness series into `count` buckets, normalised so the loudest is 1. */
export function toPeaks(levels: readonly number[], count = PEAK_COUNT): number[] {
  const buckets = Array.from({ length: count }, (_, i) => {
    const start = Math.floor((i * levels.length) / count);
    const end = Math.max(start + 1, Math.floor(((i + 1) * levels.length) / count));
    return Math.max(0, ...levels.slice(start, end));
  });
  const top = Math.max(...buckets, 0.0001);
  return buckets.map((value) => Math.round((value / top) * 100) / 100);
}

function errorOf(error: unknown): RecorderError {
  if (!(error instanceof DOMException)) return "failed";
  if (error.name === "NotAllowedError" || error.name === "SecurityError") return "denied";
  return error.name === "NotFoundError" ? "no-mic" : "failed";
}

interface Session {
  stream: MediaStream;
  recorder: MediaRecorder;
  context: AudioContext;
  chunks: Blob[];
  levels: number[];
  startedAt: number;
  frame: number;
}

function release(session: Session) {
  cancelAnimationFrame(session.frame);
  for (const track of session.stream.getTracks()) track.stop();
  void session.context.close().catch(() => undefined);
}

/** Records the microphone with MediaRecorder and samples its loudness for a live waveform. */
export function useVoiceRecorder() {
  const [status, setStatus] = useState<RecorderStatus>("idle");
  const [error, setError] = useState<RecorderError | null>(null);
  /** Recent loudness (0..1), newest last: the live waveform. */
  const [levels, setLevels] = useState<number[]>([]);
  const [elapsedMs, setElapsedMs] = useState(0);
  const session = useRef<Session | null>(null);
  /** A stop/cancel that came while the permission prompt was still open. */
  const abandoned = useRef(false);

  const reset = useCallback(() => {
    setStatus("idle");
    setLevels([]);
    setElapsedMs(0);
  }, []);

  const start = useCallback(async () => {
    if (session.current || status !== "idle") return;
    setError(null);
    if (typeof MediaRecorder === "undefined" || !navigator.mediaDevices?.getUserMedia) return setError("unsupported");
    abandoned.current = false;
    setStatus("starting");
    let stream: MediaStream;
    try {
      stream = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true } });
    } catch (e) {
      reset();
      return setError(errorOf(e));
    }
    if (abandoned.current) {
      for (const track of stream.getTracks()) track.stop();
      return reset();
    }
    const mimeType = MIME_TYPES.find((type) => MediaRecorder.isTypeSupported(type));
    const recorder = new MediaRecorder(stream, mimeType ? { mimeType } : undefined);
    const context = new AudioContext();
    // iOS starts a context created after an await suspended, which would draw a flat line.
    void context.resume().catch(() => undefined);
    const analyser = context.createAnalyser();
    analyser.fftSize = 1024;
    context.createMediaStreamSource(stream).connect(analyser);
    const samples = new Float32Array(analyser.fftSize);
    const current: Session = { stream, recorder, context, chunks: [], levels: [], startedAt: Date.now(), frame: 0 };
    recorder.ondataavailable = (event) => event.data.size > 0 && current.chunks.push(event.data);
    recorder.start(250);

    let last = 0;
    const tick = (now: number) => {
      if (now - last >= SAMPLE_MS) {
        last = now;
        analyser.getFloatTimeDomainData(samples);
        let sum = 0;
        for (const sample of samples) sum += sample * sample;
        current.levels.push(Math.sqrt(sum / samples.length));
        setLevels(current.levels.slice(-LIVE_BARS).map((rms) => Math.min(1, rms * 6)));
        setElapsedMs(Date.now() - current.startedAt);
      }
      current.frame = requestAnimationFrame(tick);
    };
    current.frame = requestAnimationFrame(tick);
    session.current = current;
    setStatus("recording");
  }, [reset, status]);

  /** Ends the recording. Null when it was too short to be a message. */
  const stop = useCallback(async (): Promise<VoiceClip | null> => {
    const current = session.current;
    if (!current) {
      abandoned.current = true;
      return null;
    }
    session.current = null;
    const stopped = new Promise<void>((resolve) => (current.recorder.onstop = () => resolve()));
    current.recorder.stop();
    await stopped;
    release(current);
    reset();
    const durationMs = Date.now() - current.startedAt;
    if (durationMs < MIN_DURATION_MS || !current.chunks.length) return null;
    const type = current.recorder.mimeType || current.chunks[0]?.type || "audio/webm";
    return { blob: new Blob(current.chunks, { type }), mimeType: type, durationMs, peaks: toPeaks(current.levels) };
  }, [reset]);

  const cancel = useCallback(() => {
    const current = session.current;
    abandoned.current = true;
    session.current = null;
    if (current) {
      current.recorder.onstop = null;
      if (current.recorder.state !== "inactive") current.recorder.stop();
      release(current);
    }
    reset();
  }, [reset]);

  useEffect(
    () => () => {
      const current = session.current;
      if (!current) return;
      if (current.recorder.state !== "inactive") current.recorder.stop();
      release(current);
    },
    [],
  );

  return { status, error, levels, elapsedMs, start, stop, cancel, clearError: useCallback(() => setError(null), []) };
}
