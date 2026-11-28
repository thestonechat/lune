/**
 * Conversation plumbing between the UI and a `ChatClient`: follows the user's one conversation (open, then live
 * events), sends in order, and stops. Framework-free; the UI folds what it hands over.
 */
import { AgentApiError, type AgentEvent, type SendMessageRequest, type Timeline } from '@lune/agent/client';
import type { ChatClient } from './transport';

export interface ChatListener {
  /** The conversation so far; live events follow. */
  load(timeline: Timeline): void;
  event(event: AgentEvent): void;
  error(message: string): void;
}

export type Outgoing = Pick<SendMessageRequest, 'text' | 'context' | 'voice'>;

export interface ChatController {
  /** Opens the conversation and follows it; calling again starts over (after unlocking, a backend switch). */
  connect(): void;
  /** Stops following. */
  close(): void;
  /** Adds to the conversation — while a run is busy the agent picks it up between tool calls. Rejects if not stored. */
  send(message: Outgoing): Promise<void>;
  /** Interrupts the run in flight. */
  stop(): void;
}

/** Server errors carry a readable message; anything else (offline, a bad response) reads as unreachable. */
export function messageOf(error: unknown): string {
  if (!(error instanceof AgentApiError)) return 'Lune is not reachable right now.';
  return error.status === 401 ? 'Your session ended. Unlock Lune and try again.' : error.message;
}

export function createChatController(client: ChatClient, listener: ChatListener): ChatController {
  let stream: AbortController | null = null;
  let queue: Promise<unknown> = Promise.resolve();

  async function follow(signal: AbortSignal) {
    try {
      const timeline = await client.open();
      if (signal.aborted) return;
      listener.load(timeline);
      for await (const event of client.events(timeline.cursor, signal)) listener.event(event);
    } catch (error) {
      if (!signal.aborted) listener.error(messageOf(error));
    }
  }

  const close = () => {
    stream?.abort();
    stream = null;
  };

  return {
    connect() {
      close();
      stream = new AbortController();
      void follow(stream.signal);
    },
    close,
    send(message) {
      const sent = queue.then(() => client.send({ ...message, clientRequestId: crypto.randomUUID() }));
      queue = sent.catch(() => undefined);
      return sent.then(() => undefined);
    },
    stop() {
      client.interrupt().catch((error: unknown) => listener.error(messageOf(error)));
    },
  };
}
