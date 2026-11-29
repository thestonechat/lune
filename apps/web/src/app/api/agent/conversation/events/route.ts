import { eventStream } from "@lune/agent";
import { agentDeps, driveBesideStream, ownChat, resolved } from "../../_lib";

export const maxDuration = 300;
/** Close the stream before the function is killed; the client reconnects with its cursor. */
const STREAM_MS = 270_000;

/**
 * GET /api/agent/conversation/events?after=<seq> → text/event-stream of AgentEvent.
 * Replays everything after `after` (or the Last-Event-ID header), then stays live.
 */
export async function GET(request: Request): Promise<Response> {
  const chat = await resolved(request, () => ownChat(request));
  if (chat instanceof Response) return chat;
  // A client that comes back after a crash or a timeout gets its run going again.
  driveBesideStream(chat.value);
  const after = Number(new URL(request.url).searchParams.get("after") ?? request.headers.get("last-event-id") ?? 0);
  const cursor = Number.isSafeInteger(after) && after > 0 ? after : 0;
  return new Response(eventStream(chat.value, cursor, { signal: request.signal, maxMs: STREAM_MS, deps: agentDeps(chat.value) }), {
    headers: { "Content-Type": "text/event-stream; charset=utf-8", "Cache-Control": "no-cache, no-transform", "X-Accel-Buffering": "no" },
  });
}
