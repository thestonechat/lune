/**
 * MOCK `ChatClient` — plays the scripted answers from lib/api/mock/agent.ts as @lune/agent events, in memory:
 * the one conversation's event log (gapless `seq`), served live through `events()`. Voice messages "transcribe" to a
 * fixed question and their recordings stay in memory. Like the server, messages sent
 * mid-run wait until the next safe point (between tool calls, or the end of an answer), a stopped run ends
 * `interrupted`, and messages still waiting after a run start the next one. A step's state write (payment, saved
 * approval …) only happens once that step completes, so stopping really cancels it.
 */
import { AgentApiError, buildTimeline, type AgentEvent, type AgentEventBody, type MessageContext, type ToolCategory } from '@lune/agent/client';
import { answer } from '@/lib/api/mock/agent';
import type { MockStep } from '@/lib/api/mock/agent-steps';
import { readState, update } from '@/lib/api/mock/store';
import type { ChatClient } from './transport';

const THINK_MS = 700;
const WIDGET_GAP_MS = 160;
/** Tools that move money or change wallet state. */
const ACT_TOOLS = new Set(['pay', 'swap', 'create_rule']);
const MARKET_TOOLS = new Set(['get_price', 'get_price_history', 'get_onchain_flows', 'check_token']);
const WEB_TOOLS = new Set(['web_search', 'read_webpage', 'read_selection']);
const categoryOf = (name: string): ToolCategory => (MARKET_TOOLS.has(name) ? 'market' : WEB_TOOLS.has(name) ? 'web' : 'wallet');

interface Message {
  text: string;
  context: MessageContext | null;
}

interface Conversation {
  events: AgentEvent[];
  listeners: Set<() => void>;
  waiting: (Message & { seq: number })[];
  run: { id: string; abort: AbortController } | null;
  requests: Map<string, number>;
}

const conversation: Conversation = { events: [], listeners: new Set(), waiting: [], run: null, requests: new Map() };

const MOCK_TRANSCRIPT = 'Why did SOL drop this morning?';
const recordings = new Map<string, { blob: Blob; durationMs: number }>();

function sleep(ms: number, signal: AbortSignal): Promise<void> {
  return new Promise((resolve, reject) => {
    signal.throwIfAborted();
    const onAbort = () => {
      clearTimeout(timer);
      reject(signal.reason);
    };
    const timer = setTimeout(() => {
      signal.removeEventListener('abort', onAbort);
      resolve();
    }, ms);
    signal.addEventListener('abort', onAbort, { once: true });
  });
}

function append(conversation: Conversation, runId: string | null, body: AgentEventBody): AgentEvent {
  const event: AgentEvent = { ...body, seq: conversation.events.length + 1, runId, at: new Date().toISOString() };
  conversation.events.push(event);
  for (const wake of conversation.listeners) wake();
  return event;
}

async function drive(conversation: Conversation): Promise<void> {
  const run = { id: crypto.randomUUID(), abort: new AbortController() };
  const { signal } = run.abort;
  conversation.run = run;
  const emit = (body: AgentEventBody) => {
    if (!signal.aborted) append(conversation, run.id, body);
  };
  /** Delivered, answered once the current answer is done. */
  const followUps: Message[] = [];
  const deliver = () => {
    for (const message of conversation.waiting.splice(0)) {
      emit({ type: 'user_message_delivered', messageSeq: message.seq });
      followUps.push(message);
    }
  };

  const say = async (text: string, interim: boolean) => {
    const messageId = crypto.randomUUID();
    const words = text.match(/\s*\S+/g) ?? [];
    for (let i = 0; i < words.length; ) {
      const size = 1 + Math.floor(Math.random() * 3);
      emit({ type: 'text_delta', messageId, delta: words.slice(i, i + size).join('') });
      i += size;
      await sleep(30 + Math.random() * 45, signal);
    }
    emit({ type: 'assistant_message', messageId, text, interim });
  };

  const play = async (steps: MockStep[]) => {
    for (const [index, step] of steps.entries()) {
      switch (step.kind) {
        case 'say':
          // Like the model: text right before a tool call is a progress note.
          await say(step.text, steps[index + 1]?.kind === 'tool');
          break;
        case 'tool': {
          const toolCallId = `call_${crypto.randomUUID()}`;
          emit({ type: 'tool_started', toolCallId, name: step.name, label: step.label, kind: ACT_TOOLS.has(step.name) ? 'act' : 'read', category: categoryOf(step.name) });
          await sleep(step.ms, signal);
          if (step.effect) await update(step.effect);
          emit({ type: 'tool_finished', toolCallId, ok: step.ok ?? true, summary: step.doneLabel ?? null, detail: step.detail });
          for (const widget of step.widgets ?? []) {
            await sleep(WIDGET_GAP_MS, signal);
            emit({ type: 'widget', widgetId: crypto.randomUUID(), widget });
          }
          deliver();
          await sleep(220, signal);
          break;
        }
        case 'show':
          await sleep(WIDGET_GAP_MS, signal);
          emit({ type: 'widget', widgetId: crypto.randomUUID(), widget: step.widget });
          break;
        case 'approval':
          await sleep(300, signal);
          await update(step.effect);
          emit({ type: 'approval_required', approval: step.approval });
          break;
      }
    }
  };

  try {
    emit({ type: 'run_started' });
    deliver();
    while (followUps.length) {
      const message = followUps.shift()!;
      await sleep(THINK_MS, signal);
      await play(answer(await readState(), { text: message.text, context: message.context?.selection ?? null }));
      deliver();
    }
    emit({ type: 'run_finished', status: 'completed', error: null });
  } catch (error) {
    if (!signal.aborted) emit({ type: 'run_finished', status: 'failed', error: error instanceof Error ? error.message : 'Lune could not answer' });
  } finally {
    if (conversation.run === run) conversation.run = null;
  }
  // Messages that arrived too late for this run (or were cut off by stop) start the next one, like the server's driver.
  if (conversation.waiting.length && !conversation.run) void drive(conversation);
}

function interrupt(conversation: Conversation): boolean {
  const run = conversation.run;
  if (!run) return false;
  run.abort.abort();
  conversation.run = null;
  append(conversation, run.id, { type: 'run_finished', status: 'interrupted', error: null });
  return true;
}

const CONVERSATION_ID = '00000000-0000-4000-8000-000000000000';

export const mockChatClient: ChatClient = {
  async send({ text, context, voice, clientRequestId, interrupt: stopFirst }) {
    const duplicate = clientRequestId ? conversation.requests.get(clientRequestId) : undefined;
    if (duplicate !== undefined) return { conversationId: CONVERSATION_ID, messageSeq: duplicate, duplicate: true };

    const spoken = voice ? { voice: { ...voice, durationMs: recordings.get(voice.audioId)?.durationMs ?? 0 } } : {};
    const { seq } = append(conversation, conversation.run?.id ?? null, { type: 'user_message', text, ...(context ? { context } : {}), ...spoken });
    if (clientRequestId) conversation.requests.set(clientRequestId, seq);
    conversation.waiting.push({ seq, text, context: context ?? null });
    if (stopFirst) interrupt(conversation);
    if (!conversation.run) void drive(conversation);
    return { conversationId: CONVERSATION_ID, messageSeq: seq, duplicate: false };
  },

  async interrupt() {
    return interrupt(conversation);
  },

  async open() {
    return buildTimeline(conversation.events);
  },

  async *events(after, signal) {
    let cursor = after;
    while (!signal.aborted) {
      while (cursor < conversation.events.length && !signal.aborted) yield conversation.events[cursor++]!;
      await new Promise<void>((resolve) => {
        const wake = () => {
          conversation.listeners.delete(wake);
          signal.removeEventListener('abort', wake);
          resolve();
        };
        conversation.listeners.add(wake);
        signal.addEventListener('abort', wake, { once: true });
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
    if (!recording) throw new AgentApiError(404, 'not_found', 'This recording is gone.');
    return recording.blob;
  },
};
