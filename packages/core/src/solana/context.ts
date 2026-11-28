/**
 * Server-side chain context: the RPC connection and the fee payer.
 * The fee payer pays SOL fees and rent — it has no role on any smart account and cannot move user funds.
 * On devnet it is also the bank: it issues the test tokens and is the other side of every swap.
 */
import { Connection, type Keypair, type PublicKey } from "@solana/web3.js";
import type { Network } from "../contracts/common";
import { asSolanaAddress, type SolanaAddress, type SolanaSignature } from "../types";
import { keypairFromJson } from "./keys";

export type ChainContext = { connection: Connection; feePayer: Keypair; network: Network };

/** Where Lune's swap fee goes on devnet: the treasury wallet `bun run bank` creates (.keys/treasury.json). */
export const DEVNET_TREASURY = asSolanaAddress("H2iNnxvQ2LY9rEX4CxZGcTChtMMYyTufBAopxSMzRR8c");

/** For one RPC request, so an RPC that stops answering fails instead of hanging. A confirmation is many short requests (`sendTransaction`), each with this limit. */
const RPC_TIMEOUT_MS = 15_000;

export function chainContext(env: Record<string, string | undefined> = process.env): ChainContext {
  if (!env.SOLANA_RPC_URL) throw new Error("SOLANA_RPC_URL is not set");
  if (!env.FEE_PAYER_SECRET_KEY) throw new Error("FEE_PAYER_SECRET_KEY is not set");
  return {
    connection: new Connection(env.SOLANA_RPC_URL, {
      commitment: "confirmed",
      fetchMiddleware: (info, init, next) => next(info, { ...init, signal: AbortSignal.timeout(RPC_TIMEOUT_MS) }),
    }),
    feePayer: keypairFromJson(env.FEE_PAYER_SECRET_KEY),
    network: env.SOLANA_NETWORK === "mainnet" ? "mainnet" : "devnet",
  };
}

export function toAddress(publicKey: PublicKey): SolanaAddress {
  return asSolanaAddress(publicKey.toBase58());
}

export function explorerUrl(kind: "tx" | "address", value: SolanaSignature | SolanaAddress, network: Network): string {
  return `https://explorer.solana.com/${kind}/${value}${network === "devnet" ? "?cluster=devnet" : ""}`;
}
