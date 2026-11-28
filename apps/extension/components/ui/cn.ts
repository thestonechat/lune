import { twMerge } from 'tailwind-merge';

/** Joins class names, skipping falsy values; later Tailwind classes win over conflicting earlier ones (size-5 beats size-6). */
export function cn(...classes: (string | false | null | undefined)[]): string {
  return twMerge(classes.filter(Boolean).join(' '));
}
