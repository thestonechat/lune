import { expect, test } from "bun:test";
import { tools } from "./tools";
import { prepareCall } from "./tools/registry";
import { chooseCut, toolsFor, toWire, type TranscriptMessage } from "./transcript";

const RUN = "11111111-1111-4111-8111-111111111111";
const stored = (id: number) => ({ id, runId: RUN });
const user = (id: number, content = "a question"): TranscriptMessage => ({ ...stored(id), role: "user", content });
const answer = (id: number, content = "an answer"): TranscriptMessage => ({ ...stored(id), role: "assistant", content, toolCalls: [] });

/** One exchange with a tool call: user, assistant calling a tool, its result, the answer. Ids `first`..`first + 3`. */
const exchange = (first: number, result = "42"): TranscriptMessage[] => [
  user(first),
  { ...stored(first + 1), role: "assistant", content: null, toolCalls: [{ id: `call-${first}`, type: "function", function: { name: "get_price", arguments: "{}" } }] },
  { ...stored(first + 2), role: "tool", content: result, toolCallId: `call-${first}` },
  answer(first + 3),
];

test("a compaction folds the oldest exchanges whole: what stays starts with a user message", () => {
  const transcript = Array.from({ length: 10 }, (_, index) => exchange(index * 4 + 1)).flat();
  const cut = chooseCut(transcript);
  // About 60% of ten exchanges of the same size, extended to the end of an exchange.
  expect([24, 28]).toContain(cut.length);
  expect(transcript[cut.length]?.role).toBe("user");
  expect(cut.at(-1)?.role).toBe("assistant");
});

test("the cut goes by size, not by count: one huge old tool result is most of what is folded", () => {
  const transcript = [...exchange(1, "x".repeat(40_000)), ...Array.from({ length: 5 }, (_, index) => exchange(index * 4 + 5)).flat()];
  expect(chooseCut(transcript).map((message) => message.id)).toEqual([1, 2, 3, 4]);
});

test("the recent thread is never folded: short chats and one long run stay as they are", () => {
  expect(chooseCut([])).toEqual([]);
  expect(chooseCut([...exchange(1), ...exchange(5)])).toEqual([]);
  // One user message followed by a long run of tool calls: there is no exchange boundary to cut at.
  const longRun = [user(1), ...Array.from({ length: 12 }, (_, index) => exchange(index * 4 + 2).slice(1, 3)).flat()];
  expect(chooseCut(longRun)).toEqual([]);
});

test("at least eight messages stay, and the cut backs up to an exchange boundary to keep them", () => {
  // Two small exchanges after a big one: the cut may not eat into the last eight messages.
  const transcript = [...exchange(1, "x".repeat(8_000)), ...exchange(5, "x".repeat(8_000)), ...exchange(9), ...exchange(13)];
  const cut = chooseCut(transcript);
  expect(cut.map((message) => message.id)).toEqual([1, 2, 3, 4, 5, 6, 7, 8]);
  expect(transcript.length - cut.length).toBe(8);
});

test("the model gets the whole live transcript, with tool output of earlier runs clipped", () => {
  const old = exchange(1, "y".repeat(5_000)).map((message) => ({ ...message, runId: "22222222-2222-4222-8222-222222222222" }));
  const wire = toWire("system", [...old, ...Array.from({ length: 30 }, (_, index) => exchange(index * 4 + 5)).flat()], RUN);
  expect(wire.length).toBe(1 + 124);
  expect(wire[3]).toMatchObject({ role: "tool" });
  expect(wire[3]?.content?.length).toBeLessThan(1_700);
});

test("a run a rule drives (the daily brief) only reads: no acting tool is offered, and none can be called", () => {
  const BRIEF = "22222222-2222-4222-8222-222222222222";
  const cue: TranscriptMessage = { id: 5, runId: BRIEF, role: "user", content: "Write the brief.", rule: "Morning brief · every day at 8:00" };
  const transcript = [...exchange(1), cue];
  const acting = tools.filter((tool) => tool.kind === "act").map((tool) => tool.name);
  expect(acting.sort()).toEqual(["create_rule", "pause_rule", "pay", "swap"]);

  const offered = toolsFor(transcript, BRIEF, tools);
  expect(offered.map((tool) => tool.name)).toEqual(tools.filter((tool) => !acting.includes(tool.name)).map((tool) => tool.name));
  expect(offered.map((tool) => tool.name)).toEqual(expect.arrayContaining(["get_news", "web_search", "get_portfolio", "get_history", "send_widget"]));
  for (const name of acting) {
    const call = prepareCall(offered, { id: "c", type: "function", function: { name, arguments: "{}" } });
    expect(call).toMatchObject({ ok: false, error: expect.stringContaining(`Unknown tool "${name}"`) });
  }
  // The user's own run, before or after it in the same conversation, has every tool.
  expect(toolsFor(transcript, RUN, tools)).toBe(tools);
});
