/**
 * Server-held keys. Each wallet has its own AI keypair, stored sealed (AES-256-GCM, key in AI_KEY_ENCRYPTION_KEY)
 * in `wallet_signers.secret_ciphertext`. On-chain that key only has the limited AI role.
 */
import { createPublicKey, verify } from "node:crypto";
import { Keypair, PublicKey } from "@solana/web3.js";
import { asSolanaAddress, type SolanaAddress } from "../types";

const IV_BYTES = 12;

/** Parses a secret key in solana-keygen format: a JSON array of 64 bytes (the contents of a `.keys/*.json` file). */
export function keypairFromJson(json: string): Keypair {
  return Keypair.fromSecretKey(Uint8Array.from(JSON.parse(json) as number[]));
}

function sealingKey(env: Record<string, string | undefined>): Promise<CryptoKey> {
  const raw = Buffer.from(env.AI_KEY_ENCRYPTION_KEY ?? "", "base64");
  if (raw.length !== 32) throw new Error("AI_KEY_ENCRYPTION_KEY must be 32 random bytes, base64-encoded");
  return crypto.subtle.importKey("raw", raw, "AES-GCM", false, ["encrypt", "decrypt"]);
}

/** → `iv ‖ ciphertext ‖ tag`, ready for the bytea column. */
export async function sealKeypair(keypair: Keypair, env: Record<string, string | undefined> = process.env): Promise<Buffer> {
  const iv = crypto.getRandomValues(new Uint8Array(IV_BYTES));
  const sealed = await crypto.subtle.encrypt({ name: "AES-GCM", iv }, await sealingKey(env), Buffer.from(keypair.secretKey));
  return Buffer.concat([iv, Buffer.from(sealed)]);
}

/** A fresh AI keypair for a new wallet: the public key gets the limited on-chain role, the sealed secret goes into the database. */
export async function createAiKey(env: Record<string, string | undefined> = process.env): Promise<{ publicKey: SolanaAddress; sealed: Buffer }> {
  const keypair = Keypair.generate();
  return { publicKey: asSolanaAddress(keypair.publicKey.toBase58()), sealed: await sealKeypair(keypair, env) };
}

export async function openKeypair(sealed: Uint8Array, env: Record<string, string | undefined> = process.env): Promise<Keypair> {
  const data = Buffer.from(sealed);
  const opened = await crypto.subtle.decrypt(
    { name: "AES-GCM", iv: data.subarray(0, IV_BYTES) },
    await sealingKey(env),
    data.subarray(IV_BYTES),
  );
  return Keypair.fromSecretKey(new Uint8Array(opened));
}

/** DER header that turns a raw 32-byte ed25519 public key into the SPKI form node:crypto imports. */
const ED25519_SPKI = Buffer.from("302a300506032b6570032100", "hex");

/**
 * Did the device key at `publicKey` sign exactly these bytes? For what an owner signs that is NOT a transaction:
 * login challenges and confirmations (`ownerConfirmationMessage`).
 */
export function verifyDeviceSignature(publicKey: SolanaAddress, message: Uint8Array, signature: Uint8Array): boolean {
  const key = createPublicKey({ key: Buffer.concat([ED25519_SPKI, new PublicKey(publicKey).toBytes()]), format: "der", type: "spki" });
  return signature.length === 64 && verify(null, message, key, signature);
}
