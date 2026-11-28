/** Shared motion tokens — one rhythm for every surface. MotionConfig reducedMotion="user" honors the OS setting. */
import type { Transition, Variants } from 'motion/react';

export const spring: Transition = { type: 'spring', stiffness: 420, damping: 34, mass: 0.8 };
export const softSpring: Transition = { type: 'spring', stiffness: 220, damping: 26 };
export const fast: Transition = { duration: 0.14, ease: [0.4, 0, 1, 1] };

/** Screen-to-screen: forward slides in from the right, back from the left. Exit is faster than enter. */
export const screen: Variants = {
  enter: (dir: 1 | -1) => ({ opacity: 0, x: 24 * dir }),
  center: { opacity: 1, x: 0, transition: spring },
  exit: (dir: 1 | -1) => ({ opacity: 0, x: -16 * dir, transition: fast }),
};

export const fadeUp: Variants = {
  hidden: { opacity: 0, y: 8 },
  show: { opacity: 1, y: 0, transition: spring },
  exit: { opacity: 0, y: -4, transition: fast },
};

/** Parent for staggered lists (40ms per item). */
export const stagger: Variants = { show: { transition: { staggerChildren: 0.04 } } };
