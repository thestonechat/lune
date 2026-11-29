import { expect, test } from "bun:test";
import { type AgentEvent, type AgentEventBody, RUN_FAILED, runFinished } from "./events";
import { buildTimeline } from "./timeline";

const RUN = "11111111-1111-4111-8111-111111111111";

/** Numbers the events like the log does; `runId` defaults to the run for everything but user messages. */
function log(...entries: (AgentEventBody & { runId?: string | null })[]): AgentEvent[] {
  return entries.map(({ runId, ...body }, index) => ({
    ...body,
    seq: index + 1,
    runId: runId === undefined ? (body.type === "user_message" ? null : RUN) : runId,
    at: new Date(Date.UTC(2026, 10, 27, 12, 0, index)).toISOString(),
  }));
}

const tool = (toolCallId: string): AgentEventBody => ({ type: "tool_started", toolCallId, name: "get_price", label: "Checking SOL price…", kind: "read", category: "market" });

test("a message sent mid-run waits as queued, then sits where the model received it", () => {
  const events = log(
    { type: "user_message", text: "why did SOL move?" },
    { type: "run_started" },
    { type: "user_message_delivered", messageSeq: 1 },
    tool("a"),
    { type: "user_message", text: "and JUP?", runId: RUN },
    { type: "tool_finished", toolCallId: "a", ok: true, summary: "SOL $71" },
  );
  const waiting = buildTimeline(events);
  expect(waiting.items.map((item) => item.kind)).toEqual(["user", "tool", "user"]);
  expect(waiting.items.at(-1)).toMatchObject({ text: "and JUP?", delivered: false, midRun: true });

  const delivered = buildTimeline([...events, ...log({ type: "user_message_delivered", messageSeq: 5 }).map((event) => ({ ...event, seq: 7 }))]);
  expect(delivered.items.at(-1)).toMatchObject({ kind: "user", text: "and JUP?", delivered: true });
  expect(delivered.items[0]).toMatchObject({ kind: "user", delivered: true, midRun: false });
});

test("a stop marks the tools it cut off as stopped, not failed", () => {
  const { items, activeRunId } = buildTimeline(
    log(
      { type: "user_message", text: "search everything" },
      { type: "run_started" },
      tool("reported"),
      tool("silent"),
      { type: "tool_finished", toolCallId: "reported", ok: false, stopped: true, summary: "Stopped checking SOL price" },
      { type: "run_finished", status: "interrupted", error: null },
    ),
  );
  expect(items.filter((item) => item.kind === "tool")).toMatchObject([
    { id: "reported", status: "failed", stopped: true },
    { id: "silent", status: "failed", stopped: true },
  ]);
  expect(items.at(-1)).toMatchObject({ kind: "notice", status: "interrupted" });
  expect(activeRunId).toBeNull();
});

test("text said next to tool calls is a progress note; a widget shown again updates in place", () => {
  const widget = (title: string): AgentEventBody => ({
    type: "widget",
    widgetId: "rule-1",
    widget: { type: "sources", items: [{ title, url: "https://example.com/", publisher: null, publishedAt: null }] },
  });
  const { items } = buildTimeline(
    log(
      { type: "user_message", text: "hi" },
      { type: "run_started" },
      { type: "text_delta", messageId: "m1", delta: "Let me look" },
      { type: "assistant_message", messageId: "m1", text: "Let me look.", interim: true },
      widget("before"),
      { type: "assistant_message", messageId: "m2", text: "Done." },
      widget("after"),
    ),
  );
  expect(items.map((item) => item.kind)).toEqual(["user", "assistant", "widget", "assistant"]);
  expect(items[1]).toMatchObject({ interim: true, streaming: false });
  expect(items[3]).toMatchObject({ interim: false, text: "Done." });
  expect(items[2]).toMatchObject({ widget: { items: [{ title: "after" }] } });
});

test("a finished tool says what it did and, behind its i, why", () => {
  const { items } = buildTimeline(
    log(
      { type: "run_started" },
      tool("plain"),
      { type: "tool_finished", toolCallId: "plain", ok: true, summary: "Checked SOL price" },
      tool("explained"),
      { type: "tool_finished", toolCallId: "explained", ok: true, summary: "Transaction blocked by Lune", detail: "Giorgi isn't in your contacts, so Lune didn't send anything." },
    ),
  );
  expect(items).toMatchObject([
    { id: "plain", label: "Checking SOL price…", summary: "Checked SOL price", detail: null },
    { id: "explained", summary: "Transaction blocked by Lune", detail: "Giorgi isn't in your contacts, so Lune didn't send anything." },
  ]);
});

test("a rule's message starts a turn under the rule's name, never showing what the agent was told", () => {
  const { items } = buildTimeline(
    log(
      { type: "user_message", text: "Write the brief.", rule: "Morning brief · every day at 8:00" },
      { type: "run_started" },
      { type: "user_message_delivered", messageSeq: 1 },
      { type: "assistant_message", messageId: "m1", text: "Good morning." },
    ),
  );
  expect(items).toMatchObject([
    { kind: "user", text: "Morning brief · every day at 8:00", rule: true, delivered: true },
    { kind: "assistant", text: "Good morning." },
  ]);
});

test("a spoken message keeps its recording and waveform next to the transcript", () => {
  const voice = { audioId: "33333333-3333-4333-8333-333333333333", durationMs: 4_200, peaks: [0.1, 0.8, 0.3] };
  const { items } = buildTimeline(log({ type: "user_message", text: "send Nika five dollars", voice }, { type: "user_message", text: "typed" }));
  expect(items[0]).toMatchObject({ kind: "user", text: "send Nika five dollars", voice });
  expect(items[1]).toMatchObject({ kind: "user", voice: null });
});

test("a failed run tells the chat one plain sentence; what went wrong has no way into the event", () => {
  expect(runFinished("failed")).toEqual({ type: "run_finished", status: "failed", error: "Something went wrong on my side. Try again." });
  expect([runFinished("completed"), runFinished("interrupted")]).toEqual([
    { type: "run_finished", status: "completed", error: null },
    { type: "run_finished", status: "interrupted", error: null },
  ]);
  const { items, activeRunId } = buildTimeline(log({ type: "user_message", text: "why did SOL move?" }, { type: "run_started" }, tool("cut-off"), runFinished("failed")));
  expect(items.at(-1)).toEqual({ kind: "notice", id: "notice-4", status: "failed", text: RUN_FAILED });
  expect(items[1]).toMatchObject({ kind: "tool", status: "failed", stopped: false });
  expect(activeRunId).toBeNull();
});
