/**
 * One streamed chat completion on OpenRouter (model + provider routing from @lune/core/ai).
 * Text and reasoning are forwarded as they arrive; tool calls are assembled from their fragments.
 */
import { OPENROUTER_CHAT_URL, routingBody } from "@lune/core/ai";
import { z } from "zod";
import { errorMessage, type JsonObject, parseJson } from "./json";
import type { ToolCall, WireMessage } from "./transcript";

export interface WireTool {
  type: "function";
  function: { name: string; description: string; parameters: JsonObject };
}

export interface Usage {
  promptTokens: number;
  completionTokens: number;
  costUsd: number | null;
}

export interface AssistantTurn {
  content: string | null;
  toolCalls: ToolCall[];
  usage: Usage | null;
  /** Which OpenRouter provider served the call. */
  provider: string | null;
  /** The signal fired mid-call: `content` is what had streamed so far, tool calls are dropped. */
  interrupted: boolean;
}

export interface CompletionParams {
  /** Another model than the configured chat model (routed by OpenRouter's defaults). For background work. */
  model?: string;
  messages: WireMessage[];
  /** Omit to force a plain-text answer. */
  tools?: WireTool[];
  /** The user's stop button. Aborting returns the partial turn instead of throwing. */
  signal: AbortSignal;
  onText?: (delta: string) => void;
  onReasoning?: (delta: string) => void;
}

/** How long a call may go without model data. A long answer that keeps streaming runs freely. */
const STALL_MS = 20_000;
const MAX_ATTEMPTS = 2;
const RETRY_DELAY_MS = 500;
const TEMPERATURE = 0.4;
/**
 * The most one call may write, thinking included. Answers are a few sentences and tool calls are small; a turn with
 * its thinking stays under about 3,500 tokens. Without a limit a call that goes wrong (padding, thinking in circles)
 * runs to the provider's own ceiling: 16,000 tokens, as seen.
 */
const MAX_OUTPUT_TOKENS = 8_192;

const chunkSchema = z.object({
  provider: z.string().optional(),
  error: z.object({ message: z.string().optional() }).optional(),
  usage: z
    .object({ prompt_tokens: z.number(), completion_tokens: z.number(), cost: z.number().nullish() })
    .nullish(),
  choices: z
    .array(
      z.object({
        delta: z
          .object({
            content: z.string().nullish(),
            reasoning: z.string().nullish(),
            tool_calls: z
              .array(
                z.object({
                  index: z.number().optional(),
                  id: z.string().nullish(),
                  function: z.object({ name: z.string().nullish(), arguments: z.string().nullish() }).optional(),
                }),
              )
              .nullish(),
          })
          .optional(),
      }),
    )
    .optional(),
});

/** Failed before any output reached the client, so replaying the call is safe. */
class TransientModelError extends Error {}

function retryableStatus(status: number): boolean {
  return status === 408 || status === 409 || status === 425 || status === 429 || status >= 500;
}

function stallWatch(): { signal: AbortSignal; touch: () => void; stop: () => void } {
  const controller = new AbortController();
  let timer: ReturnType<typeof setTimeout> | undefined;
  const stop = (): void => clearTimeout(timer);
  const touch = (): void => {
    stop();
    timer = setTimeout(() => controller.abort(new Error(`The model sent nothing for ${STALL_MS / 1000}s.`)), STALL_MS);
  };
  touch();
  return { signal: controller.signal, touch, stop };
}

async function streamCompletion(params: CompletionParams, stall: ReturnType<typeof stallWatch>): Promise<AssistantTurn> {
  const apiKey = process.env.OPENROUTER_API_KEY;
  if (!apiKey) throw new Error("OPENROUTER_API_KEY is not set");

  let content = "";
  let provider: string | null = null;
  let usage: Usage | null = null;
  const partials = new Map<number, { id: string; name: string; args: string }>();
  const interrupted = (): AssistantTurn => ({
    content: content.trim() === "" ? null : content.trimEnd(),
    toolCalls: [],
    usage,
    provider,
    interrupted: true,
  });

  let response: Response;
  try {
    response = await fetch(OPENROUTER_CHAT_URL, {
      method: "POST",
      headers: { Authorization: `Bearer ${apiKey}`, "Content-Type": "application/json", "X-Title": "Lune" },
      body: JSON.stringify({
        ...(params.model ? { model: params.model } : routingBody()),
        messages: params.messages,
        tools: params.tools,
        temperature: TEMPERATURE,
        max_tokens: MAX_OUTPUT_TOKENS,
        stream: true,
        usage: { include: true },
      }),
      signal: AbortSignal.any([stall.signal, params.signal]),
    });
  } catch (error) {
    if (params.signal.aborted) return interrupted();
    throw new TransientModelError(errorMessage(error), { cause: error });
  }
  if (!response.ok) {
    const message = `OpenRouter ${response.status}: ${(await response.text()).slice(0, 500)}`;
    throw retryableStatus(response.status) ? new TransientModelError(message) : new Error(message);
  }
  if (response.body === null) throw new Error("OpenRouter returned no response body");

  const handleChunk = (payload: string): void => {
    const chunk = chunkSchema.parse(parseJson(payload));
    // OpenRouter surfaces provider errors as an event mid-stream.
    if (chunk.error) throw new Error(`OpenRouter error: ${chunk.error.message ?? "unknown"}`);
    provider = chunk.provider ?? provider;
    if (chunk.usage) {
      usage = {
        promptTokens: chunk.usage.prompt_tokens,
        completionTokens: chunk.usage.completion_tokens,
        costUsd: chunk.usage.cost ?? null,
      };
    }
    const delta = chunk.choices?.[0]?.delta;
    if (!delta) return;
    if (delta.reasoning) params.onReasoning?.(delta.reasoning);
    // Models pad tool calls with blank lines; the answer starts at its first visible character.
    const text = content === "" ? (delta.content ?? "").trimStart() : (delta.content ?? "");
    if (text !== "") {
      content += text;
      params.onText?.(text);
    }
    for (const fragment of delta.tool_calls ?? []) {
      const index = fragment.index ?? 0;
      const partial = partials.get(index) ?? { id: "", name: "", args: "" };
      partial.id = fragment.id ?? partial.id;
      partial.name += fragment.function?.name ?? "";
      partial.args += fragment.function?.arguments ?? "";
      partials.set(index, partial);
    }
  };

  const reader = response.body.getReader();
  const decoder = new TextDecoder();
  let buffer = "";
  try {
    for (let read = await reader.read(); !read.done; read = await reader.read()) {
      buffer += decoder.decode(read.value, { stream: true });
      let newline = buffer.indexOf("\n");
      while (newline !== -1) {
        const line = buffer.slice(0, newline).trim();
        buffer = buffer.slice(newline + 1);
        newline = buffer.indexOf("\n");
        // Skips SSE comments (": OPENROUTER PROCESSING") and keep-alives, which continue while a provider is stuck.
        if (!line.startsWith("data: ")) continue;
        stall.touch();
        const payload = line.slice("data: ".length);
        if (payload !== "[DONE]") handleChunk(payload);
      }
    }
  } catch (error) {
    if (params.signal.aborted) return interrupted();
    // Replaying after visible text or a partial tool call would duplicate the live stream.
    if (content === "" && partials.size === 0) throw new TransientModelError(errorMessage(error), { cause: error });
    throw error;
  }

  const toolCalls: ToolCall[] = [...partials.entries()]
    .sort(([a], [b]) => a - b)
    .map(([, partial]) => partial)
    // Degrade rather than fail the turn when a provider drops a fragment.
    .filter((partial) => partial.id !== "" && partial.name !== "")
    .map((partial) => ({ id: partial.id, type: "function", function: { name: partial.name, arguments: partial.args } }));
  return { content: content.trim() === "" ? null : content.trimEnd(), toolCalls, usage, provider, interrupted: false };
}

/** Streams one completion; a transient failure before any output is retried once. */
export async function chatCompletion(params: CompletionParams): Promise<AssistantTurn> {
  for (let attempt = 1; ; attempt++) {
    const stall = stallWatch();
    try {
      return await streamCompletion(params, stall);
    } catch (error) {
      if (!(error instanceof TransientModelError) || attempt === MAX_ATTEMPTS) throw error;
      await new Promise((resolve) => setTimeout(resolve, RETRY_DELAY_MS));
    } finally {
      stall.stop();
    }
  }
}
