/**
 * The event stream transport: Server-Sent Events over a plain HTTP response, fed by tailing the persisted event
 * log. Nothing here knows which server instance runs the agent — the reader only needs the database — so it
 * works on serverless, and a client that reconnects with its last `seq` continues exactly where it stopped.
 */
import type { AgentEvent } from "./events";
import { watchConversation } from "./hub";
import { type AgentDeps, defaultDeps, driveConversation } from "./loop";
import { findLiveRun, loadEvents } from "./store";

/** How often a reader looks at the database when the writer is in another process. Same-process writes wake it at once. */
const ACTIVE_POLL_MS = 300;
const IDLE_POLL_MS = 2_000;
/** A watched conversation that stays quiet this long gets checked for a run whose driver died, or a message nobody picked up. */
const RESCUE_AFTER_MS = 5_000;
const PING_MS = 15_000;

/**
 * Yields batches of events after `after`, in order, until `signal` aborts.
 * `deps` = what a run gets if this reader has to rescue it (its driver died, or nobody picked a message up).
 */
export async function* tailEvents(conversationId: string, after: number, signal: AbortSignal, deps: AgentDeps = defaultDeps): AsyncGenerator<AgentEvent[]> {
  const watch = watchConversation(conversationId);
  let cursor = after;
  let active = (await findLiveRun(conversationId)) !== null;
  let quietSince = Date.now();
  try {
    while (!signal.aborted) {
      const events = await loadEvents(conversationId, cursor);
      const last = events.at(-1);
      if (last) {
        cursor = last.seq;
        for (const event of events) {
          if (event.type === "run_started" || event.type === "run_resumed") active = true;
          if (event.type === "run_finished") active = false;
        }
        quietSince = Date.now();
        yield events;
        continue;
      }
      if (Date.now() - quietSince > RESCUE_AFTER_MS) {
        quietSince = Date.now();
        void driveConversation(conversationId, deps).catch((error: unknown) => console.error("agent run could not be rescued", error));
      }
      await watch.next(active ? ACTIVE_POLL_MS : IDLE_POLL_MS, signal);
    }
  } finally {
    watch.close();
  }
}

export interface EventStreamOptions {
  /** Aborts when the client goes away (the request's signal). */
  signal: AbortSignal;
  /** Close the stream after this long, before the platform kills the function; the client reconnects with its cursor. */
  maxMs: number;
  /** Passed on to `tailEvents`: what a rescued run works with. */
  deps?: AgentDeps;
}

/** The SSE body for `GET …/events`: one `id: <seq>` + `data: <AgentEvent JSON>` frame per event. */
export function eventStream(conversationId: string, after: number, options: EventStreamOptions): ReadableStream<Uint8Array> {
  const encoder = new TextEncoder();
  const cancelled = new AbortController();
  const signal = AbortSignal.any([options.signal, cancelled.signal, AbortSignal.timeout(options.maxMs)]);
  return new ReadableStream<Uint8Array>({
    async start(controller) {
      const send = (text: string): void => {
        if (!cancelled.signal.aborted) controller.enqueue(encoder.encode(text));
      };
      // Reconnect quickly after the planned close; comments keep proxies from closing a quiet stream.
      send("retry: 1000\n\n");
      const ping = setInterval(() => send(": ping\n\n"), PING_MS);
      try {
        for await (const events of tailEvents(conversationId, after, signal, options.deps)) {
          send(events.map((event) => `id: ${event.seq}\ndata: ${JSON.stringify(event)}\n\n`).join(""));
        }
        if (!cancelled.signal.aborted) controller.close();
      } catch (error) {
        if (!cancelled.signal.aborted) controller.error(error);
      } finally {
        clearInterval(ping);
      }
    },
    cancel() {
      cancelled.abort();
    },
  });
}
