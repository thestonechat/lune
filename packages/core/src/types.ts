/** Branded primitives shared across packages. Brands stop an address being passed where a signature is expected. */
export type SolanaAddress = string & { readonly __brand: "SolanaAddress" };
export type SolanaSignature = string & { readonly __brand: "SolanaSignature" };

const BASE58 = /^[1-9A-HJ-NP-Za-km-z]+$/;

export function isSolanaAddress(value: string): value is SolanaAddress {
  return value.length >= 32 && value.length <= 44 && BASE58.test(value);
}

export function isSolanaSignature(value: string): value is SolanaSignature {
  return value.length >= 64 && value.length <= 88 && BASE58.test(value);
}

export function asSolanaAddress(value: string): SolanaAddress {
  if (!isSolanaAddress(value)) throw new Error(`Invalid Solana address: ${value}`);
  return value;
}

export function asSolanaSignature(value: string): SolanaSignature {
  if (!isSolanaSignature(value)) throw new Error(`Invalid Solana signature: ${value}`);
  return value;
}
