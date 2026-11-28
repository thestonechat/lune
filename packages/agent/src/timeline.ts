/**
 * Folds the event stream into what a chat screen renders. Pure and browser-safe: the server uses it to build the
 * history snapshot, clients keep applying live events to that snapshot with the same function.
 */
import type { AgentEvent, MessageContext, MessageVoice, RunEndStatus, ToolCategory, ToolKind } from "./events";
import type { Widget } from "./widgets";

export type ChatItem =
  /**
   * `delivered: false` = the model does not have it yet. `midRun` = it was sent while a run was in flight, so
   * until delivery it is queued; on delivery it moves to the point where the model actually received it.
   * `voice` = it was spoken: draw the voice bubble, with `text` as its transcript.
   * `rule` = an automation rule asked, not the user (the daily brief): `text` is the rule's name, to draw as a
   * label over the answer rather than as something the user said.
   */
  | {
      kind: "user";
      id: string;
      seq: number;
      text: string;
      context: MessageContext | null;
      voice: MessageVoice | null;
      at: string;
      delivered: boolean;
      midRun: boolean;
      rule: boolean;
    }
  /** `interim` = said while calling tools: a progress note to show small or hide, not the answer. */
  | { kind: "assistant"; id: string; text: string; streaming: boolean; interim: boolean; at: string }
  | {
      kind: "tool";
      id: string;
      name: string;
      /** What it is doing, present tense: shown while `running`. */
      label: string;
      toolKind: ToolKind;
      /** Null only for events from before tools had categories. */
      category: ToolCategory | null;
      status: "running" | "done" | "failed";
      /** With `failed`: it did not fail, the user's stop cut it off. */
      stopped: boolean;
      /** What it did, past tense: shown once it is no longer running. Null while running, or when the run was cut off. */
      summary: string | null;
      /** The explanation behind the step's "i", when the outcome has one. */
      detail: string | null;
    }
  | { kind: "widget"; id: string; widget: Widget; at: string }
  /** A run that did not end normally: stopped by the user, or failed. */
  | { kind: "notice"; id: string; status: Exclude<RunEndStatus, "completed">; text: string | null };

export interface Timeline {
  items: ChatItem[];
  /** seq of the last applied event: pass it as `after` when (re)opening the event stream. */
  cursor: number;
  /** The run in flight, if any. */
  activeRunId: string | null;
  /** Latest model thinking of the active run, for a "working on it" line. Null once text or a tool shows up. */
  thinking: string | null;
}

export const emptyTimeline: Timeline = { items: [], cursor: 0, activeRunId: null, thinking: null };

function upsert(items: ChatItem[], item: ChatItem): ChatItem[] {
  const index = items.findIndex((existing) => existing.kind === item.kind && existing.id === item.id);
  if (index === -1) return [...items, item];
  const next = [...items];
  next[index] = item;
  return next;
}

function applyToItems(items: ChatItem[], event: AgentEvent): ChatItem[] {
  switch (event.type) {
    case "user_message":
      return [
        ...items,
        {
          kind: "user",
          id: `user-${event.seq}`,
          seq: event.seq,
          // What a rule told the agent is not for the chat: its name stands where a user's message would.
          text: event.rule ?? event.text,
          context: event.context ?? null,
          voice: event.voice ?? null,
          at: event.at,
          delivered: false,
          midRun: event.runId !== null,
          rule: event.rule !== undefined,
        },
      ];
    case "user_message_delivered": {
      // The message takes its place where the model received it: after everything that happened while it waited.
      const message = items.find((item) => item.kind === "user" && item.seq === event.messageSeq);
      if (message?.kind !== "user") return items;
      return [...items.filter((item) => item !== message), { ...message, delivered: true }];
    }
    case "text_delta": {
      const current = items.find((item) => item.kind === "assistant" && item.id === event.messageId);
      const text = current?.kind === "assistant" ? current.text + event.delta : event.delta;
      return upsert(items, { kind: "assistant", id: event.messageId, text, streaming: true, interim: false, at: event.at });
    }
    case "assistant_message":
      return upsert(items, { kind: "assistant", id: event.messageId, text: event.text, streaming: false, interim: event.interim ?? false, at: event.at });
    case "tool_started":
      return upsert(items, {
        kind: "tool",
        id: event.toolCallId,
        name: event.name,
        label: event.label,
        toolKind: event.kind,
        category: event.category ?? null,
        status: "running",
        stopped: false,
        summary: null,
        detail: null,
      });
    case "tool_finished":
      return items.map((item) =>
        item.kind === "tool" && item.id === event.toolCallId
          ? { ...item, status: event.ok ? "done" : "failed", stopped: event.stopped ?? false, summary: event.summary, detail: event.detail ?? null }
          : item,
      );
    case "widget":
      return upsert(items, { kind: "widget", id: event.widgetId, widget: event.widget, at: event.at });
    case "approval_required":
    case "approval_updated":
      return upsert(items, {
        kind: "widget",
        id: `approval-${event.approval.id}`,
        widget: { type: "approval_request", approval: event.approval },
        at: event.at,
      });
    case "run_resumed":
      // The previous driver died mid-stream; its partial text will be produced again.
      return items.filter((item) => !(item.kind === "assistant" && item.streaming));
    case "run_finished": {
      const settled = items.map((item): ChatItem => {
        if (item.kind === "assistant" && item.streaming) return { ...item, streaming: false };
        if (item.kind === "tool" && item.status === "running") return { ...item, status: "failed", stopped: event.status === "interrupted" };
        return item;
      });
      if (event.status === "completed") return settled;
      return [...settled, { kind: "notice", id: `notice-${event.seq}`, status: event.status, text: event.error }];
    }
    case "run_started":
    case "reasoning_delta":
      return items;
  }
}

function applyToThinking(thinking: string | null, event: AgentEvent): string | null {
  if (event.type === "reasoning_delta") return (thinking ?? "") + event.delta;
  if (event.type === "user_message" || event.type === "user_message_delivered") return thinking;
  return null;
}

function applyToActiveRun(activeRunId: string | null, event: AgentEvent): string | null {
  if (event.type === "run_finished") return null;
  if (event.type === "run_started" || event.type === "run_resumed") return event.runId;
  return activeRunId;
}

/** Events at or before the cursor are ignored, so replays after a reconnect are harmless. */
export function applyEvent(timeline: Timeline, event: AgentEvent): Timeline {
  if (event.seq <= timeline.cursor) return timeline;
  return {
    items: applyToItems(timeline.items, event),
    cursor: event.seq,
    activeRunId: applyToActiveRun(timeline.activeRunId, event),
    thinking: applyToThinking(timeline.thinking, event),
  };
}

export function buildTimeline(events: readonly AgentEvent[]): Timeline {
  return events.reduce(applyEvent, emptyTimeline);
}
