/**
 * Address-poisoning check (PLAN §6): a new address that shares its first/last chars with a known one
 * but is not identical is a lookalike. Pure — candidate for `@lune/core`.
 */
import { asSolanaAddress } from "@lune/core/types";

const EDGE = 4;

export interface LookalikeMatch<T> {
  match: T;
  sharedPrefix: number;
  sharedSuffix: number;
}

const commonPrefix = (a: string, b: string) => {
  let i = 0;
  while (i < a.length && i < b.length && a[i] === b[i]) i++;
  return i;
};

export function findLookalike<T extends { address: string }>(address: string, known: T[]): LookalikeMatch<T> | null {
  for (const k of known) {
    if (k.address === address) continue;
    const sharedPrefix = commonPrefix(address, k.address);
    const sharedSuffix = commonPrefix([...address].reverse().join(""), [...k.address].reverse().join(""));
    if (sharedPrefix >= EDGE && sharedSuffix >= EDGE) return { match: k, sharedPrefix, sharedSuffix };
  }
  return null;
}

export function isSolanaAddress(value: string) {
  try {
    asSolanaAddress(value);
    return true;
  } catch {
    return false;
  }
}
