/**
 * The HTTP API of the agent (route handlers: apps/web/src/app/api/agent). Browser-safe.
 * A user has ONE conversation that never ends; it is created the first time it is needed.
 *
 *   POST /api/agent/messages                 SendMessageRequest → SendMessageResponse
 *        Stores the user's message and makes sure a run is working on it. While a run is in flight the message
 *        joins it at the next safe point (between tool calls); `interrupt: true` stops the run first.
 *   GET  /api/agent/conversation             → ConversationSnapshot   (fold with `timelineFrom`)
 *   GET  /api/agent/conversation/events?after= → text/event-stream of AgentEvent (`id:` = seq)
 *        Replays everything after `after` (or the Last-Event-ID header), then stays live. Reconnect any time.
 *   POST /api/agent/conversation/interrupt   → { interrupted: boolean }
 *   POST /api/agent/transcribe               multipart: `audio` (file), `durationMs` (optional) → Transcription
 *        Speech to text for a voice message; keeps the recording. Send the transcript as `text` with `voice`.
 *   GET  /api/agent/audio/:id                → the recording's bytes (the user's own only)
 *
 * Errors are `ApiError` from @lune/core/contracts.
 */
import { textSchema } from "@lune/core/contracts";
import { z } from "zod";
import { MAX_VOICE_PEAKS, messageContextSchema, readEvent } from "./events";
import { buildTimeline, type Timeline } from "./timeline";

export const MAX_MESSAGE_LENGTH = 4_000;

/** A recording is at most this big and this long. */
export const MAX_AUDIO_BYTES = 2 * 1024 * 1024;
export const MAX_VOICE_MS = 120_000;
/** The recordings Lune takes: Chrome records WebM, iOS Safari MP4, Firefox Ogg. */
export type VoiceMimeType = "audio/webm" | "audio/mp4" | "audio/ogg";

/**
 * What a recording is, told from its first bytes; null = none of the above. The type an upload names is not used:
 * a client can say anything, and not every runtime's form parser keeps it.
 */
export function voiceMimeType(bytes: Uint8Array): VoiceMimeType | null {
  const ascii = (from: number, to: number): string => String.fromCharCode(...bytes.subarray(from, to));
  if (ascii(0, 4) === "\x1aE\xdf\xa3") return "audio/webm";
  if (ascii(4, 8) === "ftyp") return "audio/mp4";
  if (ascii(0, 4) === "OggS") return "audio/ogg";
  return null;
}

export const sendMessageRequestSchema = z.object({
  text: textSchema.trim().min(1).max(MAX_MESSAGE_LENGTH),
  /** Text the user selected on a page, and where: sent along as page context instead of being pasted into `text`. */
  context: messageContextSchema.nullish(),
  /**
   * The message was spoken: `text` is the transcript from POST /api/agent/transcribe, `audioId` its recording, `peaks`
   * the waveform the recorder measured (rounded to two decimals). The server adds the recording's duration.
   */
  voice: z
    .object({ audioId: z.uuid(), peaks: z.array(z.number().min(0).max(1).transform((peak) => Math.round(peak * 100) / 100)).max(MAX_VOICE_PEAKS) })
    .nullish(),
  /** Idempotency key (e.g. a UUID per send): a retry with the same id is stored once. */
  clientRequestId: z.string().min(8).max(64).nullish(),
  /** Stop what the agent is doing and answer this instead. Default: the message joins the run in flight. */
  interrupt: z.boolean().default(false),
});
export type SendMessageRequest = z.input<typeof sendMessageRequestSchema>;

export const sendMessageResponseSchema = z.object({
  conversationId: z.uuid(),
  /** `seq` of the stored `user_message` event. */
  messageSeq: z.number().int(),
  /** This `clientRequestId` was already stored; nothing new happened. */
  duplicate: z.boolean(),
});
export type SendMessageResponse = z.infer<typeof sendMessageResponseSchema>;

/** What POST /api/agent/transcribe returns. */
export const transcriptionSchema = z.object({ audioId: z.uuid(), transcript: z.string(), durationMs: z.number().int().nonnegative() });
export type Transcription = z.infer<typeof transcriptionSchema>;

/**
 * The conversation's history as events, without the token-by-token deltas of finished runs.
 * `cursor` is the seq the snapshot is complete up to: open the event stream with `after = cursor`.
 */
export const conversationSnapshotSchema = z.object({
  conversationId: z.uuid(),
  cursor: z.number().int(),
  // An event this build cannot read (a newer build wrote it, or a broken one) is left out: one bad row must not keep the conversation from opening.
  events: z.array(z.unknown()).transform((rows) => rows.flatMap((row) => readEvent(row) ?? [])),
});
export type ConversationSnapshot = z.infer<typeof conversationSnapshotSchema>;

/** What a chat screen renders for a snapshot; keep applying live events to it with `applyEvent`. */
export function timelineFrom(snapshot: ConversationSnapshot): Timeline {
  return { ...buildTimeline(snapshot.events), cursor: snapshot.cursor };
}

export const interruptResponseSchema = z.object({ interrupted: z.boolean() });
