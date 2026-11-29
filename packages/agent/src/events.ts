/**
 * The agent's event stream: everything a chat surface needs to render a conversation, live or replayed.
 * Browser-safe. Events are persisted per conversation with a gapless, increasing `seq`, so a client that
 * (re)connects asks for "everything after seq N" and catches up from stored state.
 */
import { approvalSchema } from "@lune/core/contracts";
import { z } from "zod";
import { widgetSchema } from "./widgets";

export const toolKindSchema = z.enum(["read", "act"]);
export type ToolKind = z.infer<typeof toolKindSchema>;

export const runEndStatusSchema = z.enum(["completed", "interrupted", "failed"]);
export type RunEndStatus = z.infer<typeof runEndStatusSchema>;

/** Which family a tool belongs to, for icons and grouping. */
export const toolCategorySchema = z.enum(["market", "news", "web", "wallet", "widget"]);
export type ToolCategory = z.infer<typeof toolCategorySchema>;

export const MAX_SELECTION_LENGTH = 8_000;
const MAX_TITLE_LENGTH = 300;
/** What the user was looking at when they asked: text they selected on a page ("Ask Lune" in the extension). */
export const messageContextSchema = z.object({
  selection: z.string().trim().min(1).max(MAX_SELECTION_LENGTH),
  /** The page it was selected on. */
  url: z.url().nullish(),
  /** That page's title: names the source when there is no usable URL. Clipped, never rejected. */
  title: z
    .string()
    .transform((title) => title.trim().slice(0, MAX_TITLE_LENGTH))
    .nullish(),
});
export type MessageContext = z.infer<typeof messageContextSchema>;

export const MAX_VOICE_PEAKS = 128;
/**
 * A message the user spoke. `text` is its transcript (that is all the model gets); this is the recording behind it:
 * fetch it with `GET /api/agent/audio/:audioId`. `peaks` = the waveform, loudness per slice from 0 to 1.
 */
export const messageVoiceSchema = z.object({
  audioId: z.uuid(),
  durationMs: z.number().int().nonnegative(),
  peaks: z.array(z.number().min(0).max(1)).max(MAX_VOICE_PEAKS),
});
export type MessageVoice = z.infer<typeof messageVoiceSchema>;

/** What happened, without the envelope. This is what tools and the loop emit. */
export const agentEventBodySchema = z.discriminatedUnion("type", [
  /**
   * The user sent a message. Written the moment it arrives, also while a run is busy: then its envelope `runId`
   * is that run (the message is queued behind it); `runId: null` means it starts a run of its own.
   * `rule` = an automation rule wrote it, not the user (the rule's name): `text` is what the agent was told to do,
   * and a chat shows the rule's name in its place.
   */
  z.object({ type: z.literal("user_message"), text: z.string(), context: messageContextSchema.optional(), voice: messageVoiceSchema.optional(), rule: z.string().optional() }),
  /** The model now has the message (for a queued one: between two tool rounds). `messageSeq` = seq of its user_message. */
  z.object({ type: z.literal("user_message_delivered"), messageSeq: z.number().int() }),
  z.object({ type: z.literal("run_started") }),
  /** Another server instance took the run over after a crash or timeout; drop any half-streamed assistant text. */
  z.object({ type: z.literal("run_resumed") }),
  /** The model's thinking, for a "working on it" indicator. Not part of the answer. */
  z.object({ type: z.literal("reasoning_delta"), delta: z.string() }),
  z.object({ type: z.literal("text_delta"), messageId: z.string(), delta: z.string() }),
  /**
   * One assistant turn's text is complete. `text` is authoritative over the deltas.
   * `interim: true` = the model said this while calling tools; it is a progress note, not the answer.
   */
  z.object({ type: z.literal("assistant_message"), messageId: z.string(), text: z.string(), interim: z.boolean().optional() }),
  /** `label` says what is happening, present tense ("Checking SOL price…"). `kind: "act"` tools move money or change wallet state. */
  z.object({
    type: z.literal("tool_started"),
    toolCallId: z.string(),
    name: z.string(),
    label: z.string(),
    kind: toolKindSchema,
    category: toolCategorySchema.optional(),
  }),
  /**
   * `summary` says what happened, past tense and in plain words ("Checked SOL price in the last 24 hours",
   * "Transaction blocked by Lune"): show it in place of the label. `detail` is the optional explanation behind an
   * "i" ("Nika isn't in your contacts, so Lune didn't send anything."). Both are written by code from the tool's
   * arguments and outcome, never by the model. `stopped: true` (with `ok: false`) = cut off by the user's stop.
   */
  z.object({
    type: z.literal("tool_finished"),
    toolCallId: z.string(),
    ok: z.boolean(),
    stopped: z.boolean().optional(),
    summary: z.string().nullable(),
    detail: z.string().optional(),
  }),
  /** Show a widget. An event with a `widgetId` that already exists replaces that widget in place (a state update). */
  z.object({ type: z.literal("widget"), widgetId: z.string(), widget: widgetSchema }),
  /** The owner has to sign something. Render it like an `approval_request` widget; also a cue to notify. */
  z.object({ type: z.literal("approval_required"), approval: approvalSchema }),
  /** That approval was decided (approved, rejected, executed, expired): its card updates in place. */
  z.object({ type: z.literal("approval_updated"), approval: approvalSchema }),
  /** `error` = what a chat shows under a failed run: one plain sentence (`RUN_FAILED`), never the error itself. */
  z.object({ type: z.literal("run_finished"), status: runEndStatusSchema, error: z.string().nullable() }),
]);
export type AgentEventBody = z.infer<typeof agentEventBodySchema>;

/** What a chat is told when a run fails. What went wrong stays on the server: in its log and on the run's record. */
export const RUN_FAILED = "Something went wrong on my side. Try again.";

/** The event that ends a run. It takes no error text, so a provider's or the database's message cannot reach a chat. */
export function runFinished(status: RunEndStatus): AgentEventBody {
  return { type: "run_finished", status, error: status === "failed" ? RUN_FAILED : null };
}

const envelopeSchema = z.object({
  /** Position in the conversation; use the last one you saw as the resume cursor. */
  seq: z.number().int(),
  /** The run that produced it. For a user message: the run in flight when it arrived, null if there was none. */
  runId: z.uuid().nullable(),
  at: z.iso.datetime(),
});

export const agentEventSchema = z.intersection(envelopeSchema, agentEventBodySchema);
export type AgentEvent = z.infer<typeof envelopeSchema> & AgentEventBody;
export type AgentEventOf<Type extends AgentEvent["type"]> = Extract<AgentEvent, { type: Type }>;

/** An event as a client received it; null when this build cannot read it. Readers skip such an event instead of failing on it. */
export function readEvent(received: unknown): AgentEvent | null {
  return agentEventSchema.safeParse(received).data ?? null;
}
