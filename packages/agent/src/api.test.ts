import { expect, spyOn, test } from "bun:test";
import { conversationSnapshotSchema, sendMessageRequestSchema, timelineFrom, voiceMimeType } from "./api";
import { createAgentClient } from "./client";

const AUDIO = "33333333-3333-4333-8333-333333333333";

const bytes = (...values: (number | string)[]): Uint8Array => Uint8Array.from(values.flatMap((value) => (typeof value === "number" ? [value] : [...value].map((char) => char.charCodeAt(0)))));

test("a recording is told by its first bytes, whatever the upload calls itself", () => {
  expect(voiceMimeType(bytes(0x1a, 0x45, 0xdf, 0xa3, 0x9f, 0x42))).toBe("audio/webm");
  expect(voiceMimeType(bytes(0, 0, 0, 0x1c, "ftypiso5"))).toBe("audio/mp4");
  expect(voiceMimeType(bytes("OggS", 0, 2))).toBe("audio/ogg");
  expect(voiceMimeType(bytes("%PDF-1.7"))).toBeNull();
  expect(voiceMimeType(bytes("<html>"))).toBeNull();
  expect(voiceMimeType(new Uint8Array())).toBeNull();
});

test("a voice message carries its recording and a waveform of at most 128 peaks between 0 and 1", () => {
  const sent = sendMessageRequestSchema.parse({ text: "send Nika five dollars", voice: { audioId: AUDIO, peaks: [0, 0.123456, 1] } });
  expect(sent.voice).toEqual({ audioId: AUDIO, peaks: [0, 0.12, 1] });
  expect(sendMessageRequestSchema.parse({ text: "typed" }).voice).toBeUndefined();

  const refuses = (voice: unknown): boolean => !sendMessageRequestSchema.safeParse({ text: "hello", voice }).success;
  expect(refuses({ audioId: AUDIO, peaks: [1.5] })).toBe(true);
  expect(refuses({ audioId: AUDIO, peaks: Array.from({ length: 129 }, () => 0.5) })).toBe(true);
  expect(refuses({ audioId: "not-an-id", peaks: [] })).toBe(true);
  expect(refuses({ audioId: AUDIO })).toBe(true);
});

const event = (seq: number, body: Record<string, unknown>) => ({ seq, runId: null, at: "2026-11-28T12:00:00.000Z", ...body });

test("a conversation opens without the events this build cannot read: one bad row does not close the chat", () => {
  // What a `mailto:` source link used to leave in the log: a source with no host, which no reader accepts.
  const hostless = { type: "sources", items: [{ title: "A page", url: "mailto:someone@example.com", publisher: "", publishedAt: null, sourceUrl: "https://" }] };
  const snapshot = conversationSnapshotSchema.parse({
    conversationId: AUDIO,
    cursor: 4,
    events: [
      event(1, { type: "user_message", text: "why did SOL move?" }),
      event(2, { type: "widget", widgetId: "w", widget: hostless }),
      event(3, { type: "from_a_newer_build" }),
      event(4, { type: "user_message", text: "still here" }),
    ],
  });
  expect(snapshot.events.map(({ seq }) => seq)).toEqual([1, 4]);
  expect(timelineFrom(snapshot)).toMatchObject({ cursor: 4, items: [{ text: "why did SOL move?" }, { text: "still here" }] });
});

test("the live stream goes on past a frame this build cannot read", async () => {
  const frame = (seq: number, data: unknown) => `id: ${seq}\ndata: ${typeof data === "string" ? data : JSON.stringify(data)}\n\n`;
  const body = [
    frame(1, event(1, { type: "user_message", text: "why did SOL move?" })),
    frame(2, event(2, { type: "from_a_newer_build" })),
    frame(3, "{ cut off"),
    frame(4, event(4, { type: "run_started" })),
  ].join("");
  const fetched = spyOn(globalThis, "fetch").mockResolvedValue(new Response(body, { headers: { "Content-Type": "text/event-stream" } }));
  const seen: number[] = [];
  for await (const received of createAgentClient().events(0, new AbortController().signal)) {
    seen.push(received.seq);
    if (received.seq === 4) break;
  }
  expect(seen).toEqual([1, 4]);
  // The other test files run in this process, offline.
  fetched.mockRejectedValue(new Error("tests run offline"));
});
