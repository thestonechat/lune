"use client";

import type { ChatItem } from "@lune/agent/client";
import { useCallback, useEffect, useState } from "react";
import { rememberVoice } from "./audio";
import type { VoiceClip } from "./useVoiceRecorder";

/** A recording on its way: transcribing, then sent, until the conversation shows it as a message. */
export interface PendingVoice {
  key: string;
  clip: VoiceClip;
  /** Plays the recording before the server has it. */
  url: string;
  /** Set once transcribed; the pending bubble gives way when a message with this recording arrives. */
  audioId: string | null;
  failed: boolean;
}

export interface VoiceTransport {
  transcribe: (clip: VoiceClip) => Promise<{ audioId: string; transcript: string }>;
  /** Sends the transcript as the message, with the recording attached. */
  send: (text: string, voice: { audioId: string; peaks: number[] }) => Promise<unknown>;
}

/**
 * Voice messages from record to sent: shows the bubble right away (playing the local recording), transcribes,
 * then sends the transcript with the recording. Retry re-runs whatever failed.
 */
export function useVoiceMessages(items: readonly ChatItem[], transport: VoiceTransport) {
  const [pending, setPending] = useState<PendingVoice[]>([]);
  const patch = (key: string, change: Partial<PendingVoice>) => setPending((all) => all.map((p) => (p.key === key ? { ...p, ...change } : p)));

  const deliver = useCallback(
    async (voice: PendingVoice) => {
      patch(voice.key, { failed: false });
      try {
        const { audioId, transcript } = await transport.transcribe(voice.clip);
        rememberVoice(audioId, voice.url);
        if (!transcript.trim()) throw new Error("Nothing was heard.");
        patch(voice.key, { audioId });
        await transport.send(transcript, { audioId, peaks: voice.clip.peaks });
      } catch {
        patch(voice.key, { failed: true });
      }
    },
    [transport],
  );

  const record = useCallback(
    (clip: VoiceClip) => {
      const voice: PendingVoice = { key: crypto.randomUUID(), clip, url: URL.createObjectURL(clip.blob), audioId: null, failed: false };
      setPending((all) => [...all, voice]);
      void deliver(voice);
    },
    [deliver],
  );

  const discard = useCallback((key: string) => setPending((all) => all.filter((p) => p.key !== key)), []);

  // Delivered: the conversation now has the message, so the pending bubble steps aside.
  useEffect(() => {
    const arrived = new Set(items.flatMap((item) => (item.kind === "user" && item.voice ? [item.voice.audioId] : [])));
    setPending((all) => (all.some((p) => p.audioId && arrived.has(p.audioId)) ? all.filter((p) => !p.audioId || !arrived.has(p.audioId)) : all));
  }, [items]);

  return { pending, record, retry: deliver, discard };
}
