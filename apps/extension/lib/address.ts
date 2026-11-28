import { base58 } from '@scure/base';
import type { SolanaAddress } from '@lune/core/types';

/** A Solana address is base58 that decodes to exactly 32 bytes (an ed25519 public key or a PDA). */
export function parseSolanaAddress(text: string): SolanaAddress | null {
  const candidate = text.trim();
  if (candidate.length < 32 || candidate.length > 44) return null;
  try {
    return base58.decode(candidate).length === 32 ? (candidate as SolanaAddress) : null;
  } catch {
    return null;
  }
}

/** Base58 runs of address length that are not part of a longer base58 word. */
const ADDRESS_RUN = /(?<![1-9A-HJ-NP-Za-km-z])[1-9A-HJ-NP-Za-km-z]{32,44}(?![1-9A-HJ-NP-Za-km-z])/g;

/** Every valid Solana address in `text`, with where it starts. */
export function findAddresses(text: string): { address: SolanaAddress; index: number }[] {
  return [...text.matchAll(ADDRESS_RUN)].flatMap((match) => {
    const address = parseSolanaAddress(match[0]);
    return address ? [{ address, index: match.index }] : [];
  });
}

/** `text` with every valid Solana address in it replaced by `mark`. */
export const maskAddresses = (text: string, mark: string) => text.replace(ADDRESS_RUN, (run) => (parseSolanaAddress(run) ? mark : run));

export interface KnownAddress {
  name: string;
  address: string;
}

/** Characters compared at each end — address-poisoning vanity addresses usually match 4–6. */
const EDGE = 4;

/**
 * Address-poisoning check: same first and last characters as a known address, different in the middle.
 * Returns the known entry it imitates, or null.
 */
export function findLookalike(address: string, known: readonly KnownAddress[]): KnownAddress | null {
  const head = address.slice(0, EDGE);
  const tail = address.slice(-EDGE);
  return known.find((k) => k.address !== address && k.address.startsWith(head) && k.address.endsWith(tail)) ?? null;
}

/** Splits an address for display: emphasized edges, quieter middle. */
export function addressParts(address: string, edge = EDGE): { head: string; middle: string; tail: string } {
  if (address.length <= edge * 2) return { head: address, middle: '', tail: '' };
  return { head: address.slice(0, edge), middle: address.slice(edge, -edge), tail: address.slice(-edge) };
}
