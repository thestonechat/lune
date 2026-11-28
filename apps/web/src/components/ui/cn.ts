/** Tiny className joiner (no tailwind-merge: keep variants non-overlapping instead). */
export const cn = (...parts: (string | false | null | undefined)[]) => parts.filter(Boolean).join(" ");
