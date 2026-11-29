/**
 * @lune/agent/client — everything a chat surface needs, browser-safe: event and widget types, the timeline
 * reducer, request/response schemas, and a small HTTP client for the agent routes.
 * A user has one conversation that never ends, so nothing here takes a conversation id.
 *
 *   const agent = createAgentClient({ headers: () => ({ Authorization: `Bearer ${token}` }) });
 *   let timeline = await agent.open();
 *   for await (const event of agent.events(timeline.cursor, signal)) timeline = applyEvent(timeline, event);
 *   await agent.send({ text: "why did SOL move today?" });
 *
 * Sending while a run is in flight is the same `send` call; `agent.interrupt()` is the stop button.
 * A voice message: `const heard = await agent.transcribe(blob, durationMs)`, then
 * `agent.send({ text: heard.transcript, voice: { audioId: heard.audioId, peaks } })`; `agent.audio(audioId)` plays it back.
 */
import { apiErrorSchema } from "@lune/core/contracts";
import type { z } from "zod";
import {
  conversationSnapshotSchema,
  interruptResponseSchema,
  type SendMessageRequest,
  type SendMessageResponse,
  sendMessageResponseSchema,
  timelineFrom,
  type Transcription,
  transcriptionSchema,
} from "./api";
import { type AgentEvent, readEvent } from "./events";
import type { Timeline } from "./timeline";

export * from "./api";
export * from "./events";
export * from "./timeline";
export * from "./widgets";

export class AgentApiError extends Error {
  constructor(
    readonly status: number,
    readonly code: string,
    message: string,
  ) {
    super(message);
  }
}

export interface AgentClientOptions {
  /** Origin of the web app; empty for same-origin requests. */
  baseUrl?: string;
  /** Extra headers per request, e.g. the session token. */
  headers?: () => Record<string, string> | Promise<Record<string, string>>;
}

/** The client of the user's one conversation. */
export interface AgentClient {
  send(request: SendMessageRequest): Promise<SendMessageResponse>;
  /** The conversation so far, ready to render. */
  open(): Promise<Timeline>;
  /** Live events after `after`. Reconnects on its own and never repeats or skips an event; ends when `signal` aborts. */
  events(after: number, signal: AbortSignal): AsyncGenerator<AgentEvent>;
  /** The stop button. */
  interrupt(): Promise<boolean>;
  /** Speech to text for a recording; the server keeps it. `durationMs` = the length the recorder measured. */
  transcribe(recording: Blob, durationMs?: number): Promise<Transcription>;
  /** The recording of a voice message, to play it (`URL.createObjectURL`). */
  audio(audioId: string): Promise<Blob>;
}

const RECONNECT_MS = 1_000;

export function createAgentClient(options: AgentClientOptions = {}): AgentClient {
  const base = `${options.baseUrl ?? ""}/api/agent`;

  async function request(path: string, init: RequestInit = {}): Promise<Response> {
    const response = await fetch(`${base}${path}`, { ...init, headers: { ...(await options.headers?.()), ...init.headers } });
    if (response.ok) return response;
    const body: unknown = await response.json().catch(() => null);
    const error = apiErrorSchema.safeParse(body);
    throw new AgentApiError(response.status, error.data?.error.code ?? "internal", error.data?.error.message ?? `Request failed (${response.status})`);
  }

  async function json<Schema extends z.ZodType>(schema: Schema, path: string, body?: unknown): Promise<z.output<Schema>> {
    const init = body === undefined ? {} : { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) };
    const payload: unknown = await (await request(path, init)).json();
    return schema.parse(payload);
  }

  return {
    send: (message) => json(sendMessageResponseSchema, "/messages", message),
    interrupt: async () => (await json(interruptResponseSchema, "/conversation/interrupt", {})).interrupted,
    open: async () => timelineFrom(await json(conversationSnapshotSchema, "/conversation")),

    async *events(after, signal) {
      let cursor = after;
      while (!signal.aborted) {
        try {
          const response = await request(`/conversation/events?after=${cursor}`, { signal, headers: { Accept: "text/event-stream" } });
          if (!response.body) throw new Error("The event stream has no body.");
          for await (const event of readEvents(response.body)) {
            // Belt and braces: the server never repeats an event, a proxy replaying a buffer might.
            if (event.seq <= cursor) continue;
            cursor = event.seq;
            yield event;
          }
        } catch (error) {
          if (signal.aborted) return;
          // Not allowed / not found will not get better by retrying.
          if (error instanceof AgentApiError && error.status < 500) throw error;
        }
        // The server closes the stream now and then (function time limits); pick up where we stopped.
        await new Promise((resolve) => setTimeout(resolve, RECONNECT_MS));
      }
    },

    async transcribe(recording, durationMs) {
      const form = new FormData();
      form.append("audio", recording);
      if (durationMs !== undefined) form.append("durationMs", String(Math.round(durationMs)));
      const payload: unknown = await (await request("/transcribe", { method: "POST", body: form })).json();
      return transcriptionSchema.parse(payload);
    },
    audio: async (audioId) => (await request(`/audio/${audioId}`)).blob(),
  };
}

function readFrame(data: string): AgentEvent | null {
  try {
    const payload: unknown = JSON.parse(data);
    return readEvent(payload);
  } catch {
    return null;
  }
}

/** Parses a `text/event-stream` body into events. */
async function* readEvents(body: ReadableStream<Uint8Array>): AsyncGenerator<AgentEvent> {
  const reader = body.getReader();
  const decoder = new TextDecoder();
  let buffer = "";
  try {
    for (let read = await reader.read(); !read.done; read = await reader.read()) {
      buffer += decoder.decode(read.value, { stream: true });
      for (let end = buffer.indexOf("\n\n"); end !== -1; end = buffer.indexOf("\n\n")) {
        const frame = buffer.slice(0, end);
        buffer = buffer.slice(end + 2);
        const data = frame
          .split("\n")
          .filter((line) => line.startsWith("data:"))
          .map((line) => line.slice(5).trimStart())
          .join("\n");
        // A frame that is not an event this build can read is skipped; failing on it would end the stream at the same frame every time.
        const event = data === "" ? null : readFrame(data);
        if (event) yield event;
      }
    }
  } finally {
    reader.cancel().catch(() => undefined);
  }
}
