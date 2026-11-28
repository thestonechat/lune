import { expect, test } from "bun:test";
import { sendMessageRequestSchema, voiceMimeType } from "./api";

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
