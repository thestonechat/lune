import { expect, test } from "bun:test";
import { Keypair, PublicKey } from "@solana/web3.js";
import { asSolanaAddress, base58Encode, isSolanaAddress } from "./types";

test("an address is base58 of exactly 32 bytes: whatever passes can be made a PublicKey", () => {
  const real = ["11111111111111111111111111111111", "So11111111111111111111111111111111111111112", "2VCr972NnAEqVufkwgsN2vRun5pQSLyzAbuh8y7nt8qo", Keypair.generate().publicKey.toBase58()];
  for (const address of real) {
    expect(isSolanaAddress(address)).toBe(true);
    expect(new PublicKey(asSolanaAddress(address)).toBase58()).toBe(address);
  }
});

test("the right alphabet and length are not enough", () => {
  const wrong = [
    "1".repeat(44), // 44 zero bytes
    "1".repeat(33),
    "z".repeat(44), // more than 32 bytes
    "CfG8vKq3xW9bTz2mHc8RfYp4sJd6NgA1oE5uVi2Xk7", // 31 bytes
    "Mar1aM5pQx8vWc2NtZr7LbK4sYh3JfD9gUe6oAi1VnB2", // 33 bytes
    "So1111111111111111111111111111111111111111O", // not base58
    "",
  ];
  for (const address of wrong) {
    expect(isSolanaAddress(address)).toBe(false);
    expect(() => new PublicKey(address)).toThrow();
  }
});

test("base58Encode writes bytes the way the chain's own tools do", () => {
  for (const key of [Keypair.generate().publicKey, PublicKey.default]) expect(base58Encode(key.toBytes())).toBe(key.toBase58());
  // A signature is 64 bytes: two keys' worth, leading zero bytes included.
  const bytes = new Uint8Array(64).fill(7, 3);
  const text = base58Encode(bytes);
  expect(text.startsWith("111")).toBe(true);
  expect(text.length).toBeGreaterThanOrEqual(64);
  expect(base58Encode(new Uint8Array(0))).toBe("");
});
