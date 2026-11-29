/** Branded primitives shared across packages. Brands stop an address being passed where a signature is expected. */
export type SolanaAddress = string & { readonly __brand: "SolanaAddress" };
export type SolanaSignature = string & { readonly __brand: "SolanaSignature" };

const BASE58_ALPHABET = "123456789ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz";
const BASE58 = /^[1-9A-HJ-NP-Za-km-z]+$/;

/** Bytes → base58, the way addresses and signatures are written. */
export function base58Encode(bytes: Uint8Array): string {
  let number = 0n;
  for (const byte of bytes) number = (number << 8n) | BigInt(byte);
  let text = "";
  for (; number > 0n; number /= 58n) text = BASE58_ALPHABET.charAt(Number(number % 58n)) + text;
  // Each leading zero byte is written as a "1".
  for (const byte of bytes) {
    if (byte !== 0) break;
    text = `1${text}`;
  }
  return text;
}

/** How many bytes a base58 text stands for; null when it is not base58. */
function base58ByteLength(text: string): number | null {
  if (!BASE58.test(text)) return null;
  let number = 0n;
  for (const char of text) number = number * 58n + BigInt(BASE58_ALPHABET.indexOf(char));
  let length = text.length - text.replace(/^1+/, "").length;
  for (; number > 0n; number >>= 8n) length++;
  return length;
}

/** An address is a 32-byte public key in base58: the right alphabet and length alone can still be 31 or 44 bytes. */
export function isSolanaAddress(value: string): value is SolanaAddress {
  return value.length >= 32 && value.length <= 44 && base58ByteLength(value) === 32;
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
