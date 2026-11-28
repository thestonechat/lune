/**
 * The app's motion tokens: every animation uses one of these, so timings stay consistent.
 * Transform/opacity only. Reduced motion: CSS animations/transitions are cut globally (globals.css), motion components
 * follow `MotionConfig reducedMotion="user"`, and imperative animations must check `useReducedMotion()` themselves.
 */

/** iOS-like ease-out: quick start, long soft landing. */
export const easeOut = [0.22, 1, 0.36, 1] as const;

export const duration = { fast: 0.15, base: 0.22, slow: 0.6 } as const;

/** Small things that should snap without wobble (toggle thumb, icon swaps). */
export const snappy = { type: "spring", stiffness: 520, damping: 34, mass: 0.7 } as const;
/** Panels that travel a long way (bottom sheet). */
export const sheetSpring = { type: "spring", stiffness: 360, damping: 32 } as const;
/** A one-off celebratory pop: a touch of overshoot. */
export const popSpring = { type: "spring", stiffness: 300, damping: 16 } as const;

/** Press feedback for tappable things. Add `transform` to the element's transition list. Off under reduced motion. */
export const press = "motion-safe:active:scale-[0.97]";
/** Same for full-width rows and cards, where 0.97 would visibly shrink the edges. */
export const pressWide = "motion-safe:active:scale-[0.985]";

/** Route content fade-in (WAAPI keyframes, see PageTransition). */
export const pageIn = {
  keyframes: [
    { opacity: 0, transform: "translateY(6px)" },
    { opacity: 1, transform: "none" },
  ],
  options: { duration: duration.base * 1000, easing: `cubic-bezier(${easeOut.join(",")})` },
} as const;

/** List entrance: per-item delay (ms) and how many items cascade before the rest arrive together. Mirrors `.stagger` in globals.css. */
export const stagger = { stepMs: 25, cap: 8, totalMs: 25 * 8 + 280 } as const;
