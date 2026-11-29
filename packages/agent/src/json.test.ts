import { expect, test } from "bun:test";
import { clip, storable, storableText, truncate } from "./json";

/** Whether Postgres would take the text: no NUL, no surrogate without its other half. */
const wellFormed = (text: string) => !/\u0000|\p{Cs}/u.test(text);

test("storable text drops NUL and replaces half a surrogate pair, and leaves everything else alone", () => {
  expect(storableText("Phone\u0000First")).toBe("PhoneFirst");
  expect(storableText("cut \ud83d")).toBe("cut \ufffd");
  expect(storableText("\ude00 cut")).toBe("\ufffd cut");
  for (const text of ["plain", "rent 🏠 due", "family 👨‍👩‍👧", "ნიკა", "line\nbreak\tand tab", ""]) expect(storableText(text)).toBe(text);
});

test("storable reaches every string of a value, keys included, and keeps the rest as it is", () => {
  const body = { type: "tool_finished", ok: true, count: 3, none: null, detail: "bad\u0000", widget: { items: ["fine", "half \ud83d"], "ke\u0000y": 1 } };
  const stored: unknown = storable(body);
  expect(stored).toEqual({ type: "tool_finished", ok: true, count: 3, none: null, detail: "bad", widget: { items: ["fine", "half \ufffd"], key: 1 } });
  expect(wellFormed(JSON.stringify(stored))).toBe(true);
  const clean = { text: "all good 🏠", list: [1, "two"] };
  expect(storable(clean)).toEqual(clean);
});

test("clip never ends on the first half of a pair", () => {
  expect(clip("ab🏠cd", 2)).toBe("ab");
  expect(clip("ab🏠cd", 3)).toBe("ab");
  expect(clip("ab🏠cd", 4)).toBe("ab🏠");
  expect(clip("abc", 10)).toBe("abc");
  expect(clip("", 5)).toBe("");
});

test("truncate cuts an emoji whole and counts what it left out", () => {
  const text = `${"a".repeat(9)}🏠${"b".repeat(10)}`;
  const cut = truncate(text, 10);
  expect(wellFormed(cut)).toBe(true);
  expect(cut).toBe(`${"a".repeat(9)}\n… (truncated, 12 more characters)`);
  expect(truncate("short", 10)).toBe("short");
  expect(truncate("abcdefghij", 4)).toBe("abcd\n… (truncated, 6 more characters)");
});
