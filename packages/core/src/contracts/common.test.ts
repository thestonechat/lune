import { expect, test } from "bun:test";
import { lineSchema, positiveBaseUnitsSchema, textSchema } from "./common";

const ok = (schema: { safeParse(value: unknown): { success: boolean } }, value: unknown) => schema.safeParse(value).success;

test("text as people type it passes: any script, emoji, joined emoji", () => {
  for (const text of ["Mom", "ნიკა ბერიძე", "Zoë's café №5", "rent 🏠", "family 👨‍👩‍👧", "🇬🇪", ""]) {
    expect(ok(lineSchema, text)).toBe(true);
    expect(ok(textSchema, text)).toBe(true);
  }
});

test("what cannot be stored or shown is refused: NUL, other control characters, half a surrogate pair", () => {
  for (const text of ["Phone\u0000First", "a\u001b[31mb", "bell\u0007", "del\u007f", "next line\u0085", "half \ud83d", "\ude00 other half"]) {
    expect(ok(lineSchema, text)).toBe(false);
    expect(ok(textSchema, text)).toBe(false);
  }
});

test("a line is one line; longer text keeps its line breaks and tabs", () => {
  for (const text of ["two\nlines", "tab\there", "windows\r\nline"]) {
    expect(ok(lineSchema, text)).toBe(false);
    expect(ok(textSchema, text)).toBe(true);
  }
});

test("an amount to move or a limit to set is 1 to u64 max, in digits", () => {
  for (const amount of ["1", "20000000", "007", "18446744073709551615"]) expect(ok(positiveBaseUnitsSchema, amount)).toBe(true);
  for (const amount of ["0", "000", "", "-1", "1.5", "1e3", "0x10", " 1", "18446744073709551616", "9".repeat(21), "9".repeat(5000), 5, null]) {
    expect(ok(positiveBaseUnitsSchema, amount)).toBe(false);
  }
});
