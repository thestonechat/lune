/**
 * MOCK LAYER — an in-browser stand-in for the agent routes (`AgentTransport`, see ./transport.ts).
 * The one conversation is a seq'd `AgentEvent` log like the server's: a message sent mid-run waits until the next safe point
 * (after a tool finishes) and is then marked `user_message_delivered`; `interrupt` ends the run as "interrupted".
 * What each run does is scripted in ./mock-scripts.ts against the mock wallet (src/lib/api/mock/actions.ts).
 * Voice messages "transcribe" to a fixed question; recordings live in memory, so after a reload they can't play.
 */
import { AgentApiError, timelineFrom, type AgentEvent, type AgentEventBody, type ToolKind } from "@lune/agent/client";
import { scriptFor } from "./mock-scripts";
import type { AgentTransport } from "./transport";

export type MockEvents = AsyncGenerator<AgentEventBody, void>;

/** What a script can do. Every helper throws once the run is interrupted, so nothing changes after Stop. */
export interface ScriptContext {
  /** tool_started → wait → `work()` → tool_finished. `ok` decides success from the result (default: true). */
  tool<T>(step: { name: string; label: string; kind: ToolKind; summary?: string | ((result: T) => string); ms?: number; work: () => T; ok?: (result: T) => boolean }): AsyncGenerator<AgentEventBody, T>;
  /** One assistant message, streamed a few words at a time. */
  say(text: string): MockEvents;
  /** Model thinking, for the "working on it" line. */
  think(text: string): MockEvents;
}

interface Run {
  id: string;
  controller: AbortController;
  done: Promise<void>;
}

interface Conversation {
  events: AgentEvent[];
  /** seqs of user messages not yet handed to the run. */
  pending: number[];
  run: Run | null;
  wake: Set<() => void>;
}

const MOCK_CONVERSATION_ID = "00000000-0000-4000-8000-000000000000";
const fresh = (): Conversation => ({ events: [], pending: [], run: null, wake: new Set() });
let c = fresh();

const MOCK_TRANSCRIPT = "Why did SOL drop this morning?";
const recordings = new Map<string, { blob: Blob; durationMs: number }>();

function sleep(ms: number, signal: AbortSignal) {
  return new Promise<void>((resolve, reject) => {
    if (signal.aborted) return reject(signal.reason);
    const onAbort = () => {
      clearTimeout(timer);
      reject(signal.reason);
    };
    const timer = setTimeout(() => {
      signal.removeEventListener("abort", onAbort);
      resolve();
    }, ms);
    signal.addEventListener("abort", onAbort, { once: true });
  });
}

/** "Sent 20 tUSD to Nika." → ["Sent 20 ", "tUSD to Nika."]: 1–3 words per chunk like a model stream. */
function chunks(text: string) {
  const words = text.match(/\S+\s*/g) ?? [];
  const out: string[] = [];
  for (let i = 0; i < words.length; i += 1 + ((i * 7) % 3)) out.push(words.slice(i, i + 1 + ((i * 7) % 3)).join(""));
  return out;
}

function emit(c: Conversation, body: AgentEventBody, runId: string | null = c.run?.id ?? null): AgentEvent {
  const event: AgentEvent = { seq: c.events.length + 1, runId, at: new Date().toISOString(), ...body };
  c.events.push(event);
  for (const wake of c.wake) wake();
  c.wake.clear();
  return event;
}

/** Safe point: hand waiting messages to the run. */
function deliver(c: Conversation, queue: string[]) {
  for (const seq of c.pending.splice(0)) {
    const message = c.events[seq - 1];
    if (message?.type === "user_message") queue.push(message.text);
    emit(c, { type: "user_message_delivered", messageSeq: seq });
  }
}

function context(c: Conversation, signal: AbortSignal, queue: string[]): ScriptContext {
  return {
    async *tool({ name, label, kind, summary, ms = 900, work, ok }) {
      const toolCallId = crypto.randomUUID();
      yield { type: "tool_started", toolCallId, name, label, kind };
      await sleep(ms, signal);
      const result = work();
      yield { type: "tool_finished", toolCallId, ok: ok ? ok(result) : true, summary: (typeof summary === "function" ? summary(result) : summary) ?? null };
      deliver(c, queue);
      await sleep(160, signal);
      return result;
    },
    async *say(text) {
      const messageId = crypto.randomUUID();
      for (const delta of chunks(text)) {
        await sleep(40 + (delta.length % 4) * 15, signal);
        yield { type: "text_delta", messageId, delta };
      }
      yield { type: "assistant_message", messageId, text };
    },
    async *think(text) {
      for (const delta of chunks(text)) {
        await sleep(30, signal);
        yield { type: "reasoning_delta", delta };
      }
    },
  };
}

function drive(c: Conversation) {
  const controller = new AbortController();
  const run: Run = { id: crypto.randomUUID(), controller, done: Promise.resolve() };
  c.run = run;
  run.done = (async () => {
    const queue: string[] = [];
    const ctx = context(c, controller.signal, queue);
    emit(c, { type: "run_started" });
    deliver(c, queue);
    let end: { status: "completed" | "interrupted" | "failed"; error: string | null } = { status: "completed", error: null };
    try {
      await sleep(300, controller.signal);
      for (let text = queue.shift(); text !== undefined; text = queue.shift()) {
        for await (const body of scriptFor(text)(ctx, text)) emit(c, body);
        deliver(c, queue);
      }
    } catch (error) {
      end = controller.signal.aborted ? { status: "interrupted", error: null } : { status: "failed", error: error instanceof Error ? error.message : "Something went wrong." };
    }
    c.run = null;
    emit(c, { type: "run_finished", ...end }, run.id);
    // Like the server's driver: messages that arrived too late for this run get a run of their own.
    if (c.pending.length > 0) drive(c);
  })();
}

export const mockTransport: AgentTransport = {
  async send({ text, interrupt, voice }) {
    const durationMs = voice ? (recordings.get(voice.audioId)?.durationMs ?? 0) : 0;
    const message = emit(c, { type: "user_message", text: text.trim(), ...(voice ? { voice: { ...voice, durationMs } } : {}) });
    c.pending.push(message.seq);
    if (interrupt && c.run) {
      c.run.controller.abort();
      await c.run.done;
    }
    if (!c.run) drive(c);
    return { conversationId: MOCK_CONVERSATION_ID, messageSeq: message.seq, duplicate: false };
  },
  async interrupt() {
    const { run } = c;
    run?.controller.abort();
    return run !== null;
  },
  async open() {
    return timelineFrom({ conversationId: MOCK_CONVERSATION_ID, cursor: c.events.length, events: c.events });
  },
  async *events(after, signal) {
    const conversation = c;
    for (let cursor = after; !signal.aborted && conversation === c; ) {
      for (; cursor < conversation.events.length; cursor++) yield conversation.events[cursor];
      await new Promise<void>((resolve) => {
        const done = () => {
          conversation.wake.delete(done);
          signal.removeEventListener("abort", done);
          resolve();
        };
        conversation.wake.add(done);
        signal.addEventListener("abort", done, { once: true });
      });
    }
  },
  async transcribe(recording, durationMs = 0) {
    await new Promise((resolve) => setTimeout(resolve, 900));
    const audioId = crypto.randomUUID();
    recordings.set(audioId, { blob: recording, durationMs: Math.round(durationMs) });
    return { audioId, transcript: MOCK_TRANSCRIPT, durationMs: Math.round(durationMs) };
  },
  async audio(audioId) {
    const recording = recordings.get(audioId);
    if (!recording) throw new AgentApiError(404, "not_found", "This recording is gone.");
    return recording.blob;
  },
};

/** Starts the conversation over (dev scenarios, sign-out): stops its run and wakes its listeners so they let go. */
export function resetMockConversation() {
  const old = c;
  old.run?.controller.abort();
  c = fresh();
  for (const wake of old.wake) wake();
}

/** Replaces the conversation with a finished one, one completed run per exchange (the demo conversation). `rule`: a rule asked. */
export function seedMockConversation(exchanges: { user: string; rule?: string; events: AgentEventBody[] }[]) {
  resetMockConversation();
  for (const { user, rule, events } of exchanges) {
    const message = emit(c, { type: "user_message", text: user, ...(rule ? { rule } : {}) }, null);
    const runId = crypto.randomUUID();
    emit(c, { type: "run_started" }, runId);
    emit(c, { type: "user_message_delivered", messageSeq: message.seq }, runId);
    for (const body of events) emit(c, body, runId);
    emit(c, { type: "run_finished", status: "completed", error: null }, runId);
  }
}
