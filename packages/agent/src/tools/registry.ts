/**
 * Tool definitions and their execution. A tool is a zod input schema (→ JSON schema for the model), a human label
 * for the UI, a read/act flag and an executor. `defineTool` keeps the input typed inside a tool and erases it
 * for the registry; `executeTool` adds what every call gets: argument validation, a time limit, the stop signal
 * and an output cap.
 */
import type { Approval } from "@lune/core/contracts";
import { z } from "zod";
import type { ToolCategory, ToolKind } from "../events";
import { errorMessage, isJsonObject, type JsonObject, type JsonValue, parseJson, stripNulls, truncate } from "../json";
import type { WireTool } from "../model";
import type { ToolCall } from "../transcript";
import type { WalletProvider } from "../wallet/provider";
import type { Widget } from "../widgets";

export interface ToolContext {
  userId: string;
  conversationId: string;
  runId: string;
  /** Stable across a crash-resume of the same call: acting tools pass it on as their idempotency key. */
  toolCallId: string;
  /** Fires when the user presses stop or the tool's time is up. */
  signal: AbortSignal;
  wallet: WalletProvider;
  /**
   * Puts a widget into the chat. Give it an `id` when its state will change later (a rule waiting for approval):
   * showing the same id again, also from outside a run (`publishWidget`), updates that widget in place.
   */
  show(widget: Widget, id?: string): void;
  /** Tells the client the owner has to sign something (rendered as an approval card, and a cue to notify). */
  requestApproval(approval: Approval): void;
  /** What tools have returned so far in this conversation; lets a tool check that a URL was really seen. */
  toolOutputs: readonly string[];
  /** What the user wrote in this conversation, in their own words (page text they selected is not theirs); lets a tool check that an address was really given. */
  userTexts: readonly string[];
  /** The approval requests this conversation put to the owner, oldest first, in their latest known state. */
  approvals(): Promise<Approval[]>;
}

export interface ToolResult {
  /** What the model reads. */
  content: string;
  /**
   * What the tool did, for the user, once it is done: past tense, plain words, the action rather than its data
   * ("Checked SOL price in the last 24 hours", "Confirmed a transaction").
   */
  summary: string;
  /** Why it ended this way, in a sentence or two, for the step's "i" ("Nika isn't in your contacts, so Lune didn't send anything."). */
  detail?: string;
}

export interface ToolDefinition<Schema extends z.ZodType> {
  name: string;
  description: string;
  input: Schema;
  /** Model-facing JSON schema, when the one derived from `input` is not what the model should see. */
  parameters?: JsonObject;
  /** The tool's family, for icons and grouping in the UI. */
  category: ToolCategory;
  /**
   * `read` tools only look, and run in parallel. `act` tools move money or change wallet state: they run one at a
   * time, are never abandoned mid-flight, and must go through `context.wallet`, which decides between executing
   * with the AI key and asking the owner (the approval seam; the model has no say in it).
   */
  kind: ToolKind;
  timeoutMs?: number;
  /** Shown while the tool runs, as a gerund phrase: "Checking SOL price…". A failed call is reported as "Couldn't finish checking SOL price". */
  label(input: z.output<Schema>): string;
  execute(input: z.output<Schema>, context: ToolContext): Promise<ToolResult>;
}

export interface AgentTool {
  name: string;
  description: string;
  parameters: JsonObject;
  category: ToolCategory;
  kind: ToolKind;
  timeoutMs: number;
  /** Validates raw model arguments. `error` goes back to the model so it can fix the call. */
  parse(args: JsonValue): { ok: true; label: string; run(context: ToolContext): Promise<ToolResult> } | { ok: false; error: string };
}

const DEFAULT_TIMEOUT_MS = 30_000;
/** Roughly 3k tokens: enough for an article, small enough that a few calls don't flood the context. */
const OUTPUT_LIMIT = 12_000;

/** The JSON schema the model sees for a zod input schema. */
export function jsonSchemaOf(schema: z.ZodType): JsonObject {
  const derived = parseJson(JSON.stringify(z.toJSONSchema(schema, { io: "input" })));
  if (!isJsonObject(derived)) throw new Error("A tool's input schema must be a JSON object schema.");
  delete derived["$schema"];
  return derived;
}

export function defineTool<Schema extends z.ZodType>(definition: ToolDefinition<Schema>): AgentTool {
  return {
    name: definition.name,
    description: definition.description,
    parameters: definition.parameters ?? jsonSchemaOf(definition.input),
    category: definition.category,
    kind: definition.kind,
    timeoutMs: definition.timeoutMs ?? DEFAULT_TIMEOUT_MS,
    parse(args) {
      const parsed = definition.input.safeParse(stripNulls(args));
      if (!parsed.success) return { ok: false, error: `Invalid arguments for ${definition.name}:\n${z.prettifyError(parsed.error)}` };
      return {
        ok: true,
        label: definition.label(parsed.data),
        run: (context) => definition.execute(parsed.data, context),
      };
    },
  };
}

export function wireTools(tools: readonly AgentTool[]): WireTool[] {
  return tools.map((tool) => ({
    type: "function",
    function: { name: tool.name, description: tool.description, parameters: tool.parameters },
  }));
}

/** Tool output is JSON the model reads; keep it compact. */
export function json(value: unknown): string {
  return JSON.stringify(value);
}

export const INTERRUPTED = "Interrupted by the user before this finished.";

/** A call the model got wrong (unknown tool, bad arguments): the text goes back to the model, the UI shows nothing. */
export type PreparedCall = { ok: true; tool: AgentTool; label: string; run(context: ToolContext): Promise<ToolResult> } | { ok: false; error: string };

export function prepareCall(tools: readonly AgentTool[], call: ToolCall): PreparedCall {
  const tool = tools.find((candidate) => candidate.name === call.function.name);
  if (!tool) return { ok: false, error: `Unknown tool "${call.function.name}". Available tools: ${tools.map((candidate) => candidate.name).join(", ")}.` };
  let args: JsonValue;
  try {
    args = parseJson(call.function.arguments.trim() === "" ? "{}" : call.function.arguments);
  } catch {
    return { ok: false, error: `The arguments for ${tool.name} were not valid JSON. Call it again with a JSON object.` };
  }
  const parsed = tool.parse(args);
  return parsed.ok ? { ...parsed, tool } : parsed;
}

function rejectOn(signal: AbortSignal): Promise<never> {
  return new Promise((_, reject) => {
    if (signal.aborted) return reject(signal.reason);
    signal.addEventListener("abort", () => reject(signal.reason), { once: true });
  });
}

export interface ToolOutcome {
  ok: boolean;
  /** Cut off by the user's stop (then `ok` is false). */
  stopped: boolean;
  /** The tool result the model reads; errors are written for the model to act on. */
  content: string;
  summary: string;
  detail: string | null;
}

/**
 * Runs a prepared call under its time limit and the user's stop signal. Never throws.
 * A read tool is abandoned the moment either fires. An act tool is not abandoned on stop — a payment in flight
 * finishes and reports what happened — and a timed-out act tool says that its outcome is unknown.
 */
export async function executeTool(
  call: Extract<PreparedCall, { ok: true }>,
  context: Omit<ToolContext, "signal">,
  stop: AbortSignal,
): Promise<ToolOutcome> {
  const { tool } = call;
  const timeout = AbortSignal.timeout(tool.timeoutMs);
  const signal = AbortSignal.any([stop, timeout]);
  // "Checking SOL price…" → "checking SOL price", to say what did not get done.
  const doing = call.label.charAt(0).toLowerCase() + call.label.slice(1).replace(/…$/, "");
  const unfinished = { ok: false, stopped: false, summary: `Couldn't finish ${doing}` };
  try {
    const result = await Promise.race([call.run({ ...context, signal }), rejectOn(tool.kind === "act" ? timeout : signal)]);
    return { ok: true, stopped: false, content: truncate(result.content, OUTPUT_LIMIT), summary: result.summary, detail: result.detail ?? null };
  } catch (error) {
    if (timeout.aborted) {
      const act = tool.kind === "act";
      return {
        ...unfinished,
        content: `${tool.name} timed out after ${tool.timeoutMs / 1000}s.${act ? " Its outcome is unknown: check the wallet history before trying again." : ""}`,
        detail: act ? "This took too long. Lune can't tell yet whether it went through, so check your activity." : "This took too long, so Lune moved on without it.",
      };
    }
    if (stop.aborted) return { ok: false, stopped: true, content: INTERRUPTED, summary: `Stopped ${doing}`, detail: null };
    return { ...unfinished, content: `${tool.name} failed: ${errorMessage(error)}`, detail: "Something went wrong here, so Lune moved on without it." };
  }
}
