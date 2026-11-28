/**
 * @lune/agent — the server side of Ask Lune (Node runtime; needs DATABASE_URL and OPENROUTER_API_KEY).
 * Browser code imports types, schemas and the HTTP client from "@lune/agent/client" instead.
 *
 * A surface (route handler, CLI) does three things:
 *   sendMessage(userId, request)  → stores the message; then run `driveConversation(conversationId)` in the background
 *   eventStream / tailEvents      → everything the agent does, live or replayed from any cursor
 *   interruptConversation(id)     → the stop button
 */
import type { Approval } from "@lune/core/contracts";
import { type ConversationSnapshot, type SendMessageRequest, sendMessageRequestSchema, type SendMessageResponse } from "./api";
import type { AgentEventBody, MessageVoice } from "./events";
import { abortLocalRun, notifyConversation } from "./hub";
import { appendEvents, appendUserMessage, ensureConversation, findAudioDuration, findRunConversation, loadSnapshot, requestInterrupt } from "./store";
import type { Widget } from "./widgets";

export * from "./api";
export { compactConversation } from "./compaction";
export { getPriceHistory } from "./data/market";
export * from "./events";
export { type AgentDeps, defaultDeps, driveConversation } from "./loop";
export { ensureConversation, ensureDemoUser, loadAudio, loadSummary } from "./store";
export { eventStream, type EventStreamOptions, tailEvents } from "./stream";
export * from "./timeline";
export { tools } from "./tools";
export { transcribeVoice, VoiceError } from "./voice";
export { type AgentTool, defineTool, type ToolContext, type ToolResult } from "./tools/registry";
export * from "./wallet";
export * from "./widgets";

/**
 * Stores a user message in the user's conversation (idempotent per `clientRequestId`).
 * Null = the recording a voice message names is not one of this user's.
 * The caller then keeps `driveConversation(conversationId)` running in the background (`after()` on Vercel):
 * it starts a run, or does nothing because the run in flight will pick the message up at its next safe point.
 */
export async function sendMessage(userId: string, request: SendMessageRequest): Promise<SendMessageResponse | null> {
  const { text, context, voice, clientRequestId, interrupt } = sendMessageRequestSchema.parse(request);
  let spoken: MessageVoice | null = null;
  if (voice != null) {
    const durationMs = await findAudioDuration(userId, voice.audioId);
    if (durationMs === null) return null;
    spoken = { ...voice, durationMs };
  }
  const conversationId = await ensureConversation(userId);
  const { seq, duplicate } = await appendUserMessage(conversationId, { text, context: context ?? null, voice: spoken }, clientRequestId ?? null);
  notifyConversation(conversationId);
  if (interrupt && !duplicate) await interruptConversation(conversationId);
  return { conversationId, messageSeq: seq, duplicate };
}

/**
 * An automation rule's turn to speak (the daily brief): stores what the agent should do now in the user's
 * conversation, as a message from the rule and not from the user: chats show the rule's name and the agent's answer.
 * Idempotent per `key`. The caller then keeps `driveConversation` running, as after `sendMessage`: a run the user
 * started takes the message at its next safe point, and no second run starts beside it.
 */
export async function sendRuleMessage(userId: string, { rule, text, key }: { rule: string; text: string; key: string }): Promise<SendMessageResponse> {
  const conversationId = await ensureConversation(userId);
  const { seq, duplicate } = await appendUserMessage(conversationId, { text, context: null, voice: null, rule }, key);
  notifyConversation(conversationId);
  return { conversationId, messageSeq: seq, duplicate };
}

/**
 * The stop button. Flags the live run (any instance sees it within a heartbeat) and aborts it at once if this
 * process drives it. False = nothing was running. Follow with `driveConversation` so that a run whose driver
 * died is still brought to a clean "interrupted" end.
 */
export async function interruptConversation(conversationId: string): Promise<boolean> {
  const runId = await requestInterrupt(conversationId);
  if (runId === null) return false;
  abortLocalRun(runId);
  return true;
}

/** The user's conversation (opened on first use): its history as events and the cursor to stream from. */
export async function getChat(userId: string): Promise<ConversationSnapshot> {
  const conversationId = await ensureConversation(userId);
  return { conversationId, ...(await loadSnapshot(conversationId)) };
}

/** Writes an event into a conversation from outside a run and wakes its readers. */
async function publish(conversationId: string, runId: string | null, body: AgentEventBody): Promise<void> {
  await appendEvents(conversationId, [{ runId, body }]);
  notifyConversation(conversationId);
}

/**
 * Call when an approval the agent asked for (`approvals.agent_run_id`) has been decided — approved, rejected,
 * executed, expired: its card in the chat updates in place. Approvals that did not come from a chat are ignored.
 */
export async function publishApprovalUpdate(approval: Approval, agentRunId: string | null): Promise<void> {
  const conversationId = agentRunId === null ? null : await findRunConversation(agentRunId);
  if (conversationId !== null) await publish(conversationId, agentRunId, { type: "approval_updated", approval });
}

/**
 * Shows a widget in a conversation from outside a run, or — with the `widgetId` a tool gave it (`context.show(widget, id)`)
 * — replaces that widget's state in place: a rule that became active once its approval was signed.
 */
export function publishWidget(conversationId: string, widgetId: string, widget: Widget): Promise<void> {
  return publish(conversationId, null, { type: "widget", widgetId, widget });
}
