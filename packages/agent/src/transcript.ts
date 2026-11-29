/**
 * The model-facing transcript (rows of `agent_messages`) and the pure functions over it.
 * The transcript is the source of truth for a run: the next step is always derived from it, so a run resumes
 * after a crash or a serverless timeout by just being driven again.
 */
import { z } from "zod";
import type { MessageContext, ToolKind } from "./events";

export const toolCallSchema = z.object({
  id: z.string(),
  type: z.literal("function"),
  function: z.object({ name: z.string(), arguments: z.string() }),
});
export type ToolCall = z.infer<typeof toolCallSchema>;

interface Stored {
  id: number;
  runId: string;
}
export type TranscriptMessage =
  /** `rule` = an automation rule wrote it, not the user (the rule's name). */
  | (Stored & { role: "user"; content: string; context?: MessageContext; rule?: string })
  | (Stored & { role: "assistant"; content: string | null; toolCalls: ToolCall[] })
  | (Stored & { role: "tool"; content: string; toolCallId: string });

export type WireMessage =
  | { role: "system" | "user"; content: string }
  | { role: "assistant"; content: string | null; tool_calls?: ToolCall[] }
  | { role: "tool"; tool_call_id: string; content: string };

/** `runId` of `run_tools` = the run whose model made the calls: not the run now driving when an earlier run left them open. */
export type Step = { kind: "call_model" } | { kind: "run_tools"; calls: ToolCall[]; runId: string } | { kind: "settled" };

/**
 * Unanswered tool calls always win: the wire format needs every tool call followed by its result, so leftovers
 * from a crash mid-batch are finished first (only the unanswered ones run again). After that, a final assistant
 * message means the run is settled; anything else means the model is up.
 */
export function determineStep(transcript: readonly TranscriptMessage[]): Step {
  for (let index = transcript.length - 1; index >= 0; index--) {
    const message = transcript[index];
    if (message?.role !== "assistant") continue;
    if (message.toolCalls.length === 0) break;
    const answered = new Set(
      transcript.slice(index + 1).flatMap((later) => (later.role === "tool" ? [later.toolCallId] : [])),
    );
    const calls = message.toolCalls.filter((call) => !answered.has(call.id));
    return calls.length > 0 ? { kind: "run_tools", calls, runId: message.runId } : { kind: "call_model" };
  }
  return transcript.at(-1)?.role === "assistant" ? { kind: "settled" } : { kind: "call_model" };
}

/** Model turns a run has taken in all. A message that joins the run starts `turnsSinceUser` over; this only grows. */
export function turnsInRun(transcript: readonly TranscriptMessage[], runId: string): number {
  return transcript.filter((message) => message.runId === runId && message.role === "assistant").length;
}

/**
 * What the model said next to its latest tool calls, when nothing but their results has come since: it stands as
 * the answer if the model then has nothing to add. Null when it said nothing with them, or the user has written since.
 */
export function standingNote(transcript: readonly TranscriptMessage[], runId: string): string | null {
  let index = transcript.length - 1;
  while (transcript[index]?.role === "tool") index--;
  const asked = transcript[index];
  return asked?.role === "assistant" && asked.runId === runId && asked.toolCalls.length > 0 ? asked.content : null;
}

/** Model turns taken since the user last spoke; the loop caps this so one message can't spin forever. */
export function turnsSinceUser(transcript: readonly TranscriptMessage[]): number {
  let turns = 0;
  for (let index = transcript.length - 1; index >= 0; index--) {
    const message = transcript[index];
    if (message?.role === "user") break;
    if (message?.role === "assistant") turns++;
  }
  return turns;
}

/** Whether a rule's message is part of the run: the daily brief, written with nobody there to watch. */
export function ruleDriven(transcript: readonly TranscriptMessage[], runId: string): boolean {
  return transcript.some((message) => message.runId === runId && message.role === "user" && message.rule !== undefined);
}

/**
 * The tools a run may use. A run a rule drives only reads: what it reads (news, web pages) is never in a position
 * to move money or change the wallet, whatever it says. The acting tools are not offered and cannot be called.
 */
export function toolsFor<Tool extends { kind: ToolKind }>(transcript: readonly TranscriptMessage[], runId: string, tools: readonly Tool[]): readonly Tool[] {
  return ruleDriven(transcript, runId) ? tools.filter((tool) => tool.kind === "read") : tools;
}

/** A user message in the event log that no run has taken yet. `rule` = an automation rule wrote it, not the user. */
export interface WaitingMessage {
  seq: number;
  rule: boolean;
}

/**
 * How far into the waiting messages (oldest first) a run takes them at a safe point: the seq to deliver through,
 * or null for none. What the user writes joins the run in flight. A rule's message (the daily brief) never does: it is
 * only ever the first message of a run, and that run takes nothing after it. So a brief cannot turn the user's run
 * into one that only reads, and what the user writes is never answered by a run that cannot act.
 */
export function deliverThrough(transcript: readonly TranscriptMessage[], runId: string, waiting: readonly WaitingMessage[]): number | null {
  const [first] = waiting;
  if (!first || ruleDriven(transcript, runId)) return null;
  const started = transcript.some((message) => message.runId === runId && message.role === "user");
  if (first.rule) return started ? null : first.seq;
  const rule = waiting.findIndex((message) => message.rule);
  return (rule === -1 ? waiting.at(-1) : waiting[rule - 1])?.seq ?? null;
}

/** What the user wrote in the conversation, in their own words. Text they selected on a page is not among it: a page wrote that. */
export function saidByUser(transcript: readonly TranscriptMessage[]): string[] {
  return transcript.flatMap((message) => (message.role === "user" ? [message.content] : []));
}

const END_OF_PAGE_CONTEXT = "[end of page context]";
/** Page text cannot close its own frame: a line that looks like the end marker loses its brackets. */
const framed = (pageText: string): string => pageText.replace(/\[\s*end of page context\s*\]/gi, "(end of page context)");

/** The user's words, followed by the page text they selected — labelled, because a page wrote it, not the user. */
function withContext(content: string, context: MessageContext | undefined): string {
  if (!context) return content;
  const page = context.title ? `the page "${framed(context.title)}"${context.url ? ` (${context.url})` : ""}` : (context.url ?? "a web page");
  return `${content}\n\n[page context — text the user selected on ${page}]\n${framed(context.selection)}\n${END_OF_PAGE_CONTEXT}`;
}

/** Share of the transcript's estimated tokens a compaction folds away. */
const CUT_FRACTION = 0.6;
/** The recent thread stays verbatim: a compaction never leaves fewer messages than this. */
const MIN_REMAINING = 8;

/** Rough size of a message in tokens: characters / 4 is close enough to place the cut. */
function estimateTokens(message: TranscriptMessage): number {
  const extra = message.role === "assistant" ? JSON.stringify(message.toolCalls).length : message.role === "user" ? (message.context?.selection.length ?? 0) : 0;
  return Math.ceil(((message.content?.length ?? 0) + extra) / 4);
}

/**
 * The oldest messages a compaction (compaction.ts) folds into the summary: about CUT_FRACTION of the estimated
 * tokens, extended so the cut never splits an exchange (what stays starts with a user message), and always leaving
 * the last MIN_REMAINING messages. Empty = nothing to fold yet.
 */
export function chooseCut(transcript: readonly TranscriptMessage[]): TranscriptMessage[] {
  const target = transcript.reduce((sum, message) => sum + estimateTokens(message), 0) * CUT_FRACTION;
  let end = 0;
  let folded = 0;
  for (const message of transcript) {
    if (folded >= target) break;
    folded += estimateTokens(message);
    end++;
  }
  while (end < transcript.length && transcript[end]?.role !== "user") end++;
  if (transcript.length - end < MIN_REMAINING) {
    end = Math.max(0, transcript.length - MIN_REMAINING);
    while (end > 0 && transcript[end]?.role !== "user") end--;
  }
  return transcript.slice(0, end);
}

const OLD_TOOL_OUTPUT_LIMIT = 1_500;

/**
 * The transcript as the model gets it. How much history that is, is compaction's business (compaction.ts); here
 * tool output from earlier runs is clipped (old web pages and prices are stale anyway; the model can call again),
 * and the start is moved to a user message, so a tool batch is never split.
 */
export function toWire(system: string, transcript: readonly TranscriptMessage[], currentRunId: string): WireMessage[] {
  let start = 0;
  while (start < transcript.length && transcript[start]?.role !== "user") start++;
  const wire: WireMessage[] = [{ role: "system", content: system }];
  for (const message of transcript.slice(start)) {
    if (message.role === "user") {
      wire.push({ role: "user", content: withContext(message.content, message.context) });
    } else if (message.role === "assistant") {
      wire.push(
        message.toolCalls.length > 0
          ? { role: "assistant", content: message.content, tool_calls: message.toolCalls }
          : { role: "assistant", content: message.content },
      );
    } else {
      const stale = message.runId !== currentRunId && message.content.length > OLD_TOOL_OUTPUT_LIMIT;
      wire.push({
        role: "tool",
        tool_call_id: message.toolCallId,
        content: stale ? `${message.content.slice(0, OLD_TOOL_OUTPUT_LIMIT)}\n… (older result clipped; call the tool again for fresh data)` : message.content,
      });
    }
  }
  return wire;
}
