import { applyEvent, emptyTimeline, type AgentEvent, type Timeline } from '@lune/agent/client';
import type { VoiceTransport } from '@lune/ui/chat';
import { useCallback, useEffect, useMemo, useReducer, useState } from 'react';
import { onBackendChange } from '@/lib/api/backend';
import { isBusy, toBlocks, type ChatBlock } from '@/lib/agent/chat';
import { toMessageContext, type SelectionContext } from '@/lib/agent/context';
import { createChatController, messageOf } from '@/lib/agent/controller';
import { chatClient } from '@/lib/agent/transport';

export type ChatStatus = 'idle' | 'running';

export interface AgentChat {
  /** User messages and agent turns in display order; messages Lune hasn't read yet come last. */
  blocks: ChatBlock[];
  /** The raw timeline items (pending voice messages step aside once theirs arrives). */
  timeline: Timeline;
  status: ChatStatus;
  /** Sending or listening failed; cleared by the next send. */
  error: string | null;
  /** A message is on its way: true from a send until the conversation grows or the send fails (no double sends). */
  sending: boolean;
  /** Adds to the conversation; never blocks while Lune works. `context` goes along as page context. */
  send: (text: string, context?: SelectionContext) => void;
  /** Transcribes a recording and sends it as a voice message, with `context` as page context like a typed one. */
  voice: { transcribe: VoiceTransport['transcribe']; send: (text: string, voice: Parameters<VoiceTransport['send']>[1], context?: SelectionContext) => Promise<unknown> };
  stop: () => void;
}

type Action = { type: 'event'; event: AgentEvent } | { type: 'load'; timeline: Timeline };
const reducer = (timeline: Timeline, action: Action): Timeline => (action.type === 'load' ? action.timeline : applyEvent(timeline, action.event));

/**
 * The chat surface's single entry point: the user's one conversation as an @lune/agent timeline + send / stop.
 * Follows it while `active` (unlocked and showing); the timeline stays in memory while locked.
 */
export function useAgentChat(active: boolean): AgentChat {
  const [timeline, dispatch] = useReducer(reducer, emptyTimeline);
  const [error, setError] = useState<string | null>(null);
  /** How many blocks there were when the last message went out. */
  const [sentAt, setSentAt] = useState<number | null>(null);
  const [controller] = useState(() =>
    createChatController(chatClient, {
      load: (loaded) => {
        setError(null);
        dispatch({ type: 'load', timeline: loaded });
      },
      event: (event) => dispatch({ type: 'event', event }),
      error: setError,
    }),
  );

  useEffect(() => {
    if (!active) return;
    controller.connect();
    // A conversation lives on one backend; the dev switch reopens it from the other.
    const unsubscribe = onBackendChange(() => controller.connect());
    return () => {
      unsubscribe();
      controller.close();
    };
  }, [active, controller]);

  const blocks = useMemo(() => toBlocks(timeline), [timeline]);
  const count = blocks.length;

  const send = useCallback(
    (text: string, context?: SelectionContext) => {
      const question = text.trim();
      if (!question) return;
      setError(null);
      setSentAt(count);
      controller.send({ text: question, context: context && toMessageContext(context) }).catch((e: unknown) => setError(messageOf(e)));
    },
    [controller, count],
  );

  const voice = useMemo<AgentChat['voice']>(
    () => ({
      transcribe: (clip) => chatClient.transcribe(clip.blob, clip.durationMs),
      send: (text, recording, context) => controller.send({ text, voice: recording, context: context && toMessageContext(context) }),
    }),
    [controller],
  );

  const sending = sentAt !== null && count <= sentAt && error === null;
  return { blocks, timeline, status: isBusy(timeline) ? 'running' : 'idle', error, sending, send, voice, stop: controller.stop };
}
