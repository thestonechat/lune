/**
 * "Explain before you sign": run a transaction through the RPC's simulator and report what it would do to a
 * wallet's token balances. The result comes from executing the real instructions, not from what the AI claims.
 */
import { AccountLayout, TOKEN_PROGRAM_ID } from "@solana/spl-token";
import { PublicKey, type Connection, type VersionedTransaction } from "@solana/web3.js";
import type { SolanaAddress } from "../types";
import { toAddress } from "./context";
import { describeFailure, type ChainFailure } from "./tx";

export type SimulationResult =
  /** `changes`: the wallet's own token balances, one entry per mint that moves (negative = leaves the wallet). */
  | { ok: true; changes: { mint: SolanaAddress; delta: bigint }[] }
  /** The chain would reject the transaction. */
  | { ok: false; failure: ChainFailure; logs: string[] };

/** Simulates `tx` (signatures are not verified, so it may be unsigned) and diffs the token accounts owned by `wallet`. */
export async function simulate(connection: Connection, tx: VersionedTransaction, wallet: SolanaAddress): Promise<SimulationResult> {
  const before = await connection.getTokenAccountsByOwner(new PublicKey(wallet), { programId: TOKEN_PROGRAM_ID });
  const { value } = await connection.simulateTransaction(tx, {
    sigVerify: false,
    replaceRecentBlockhash: true,
    accounts: { encoding: "base64", addresses: before.value.map(({ pubkey }) => pubkey.toBase58()) },
  });
  if (value.err) return { ok: false, failure: describeFailure(value.err), logs: value.logs ?? [] };

  const deltas = new Map<SolanaAddress, bigint>();
  before.value.forEach(({ account }, index) => {
    const pre = AccountLayout.decode(account.data);
    // A missing entry means the account no longer exists after the transaction (closed) → balance 0.
    const post = value.accounts?.[index]?.data[0];
    const postAmount = post ? AccountLayout.decode(Buffer.from(post, "base64")).amount : 0n;
    const mint = toAddress(pre.mint);
    deltas.set(mint, (deltas.get(mint) ?? 0n) + postAmount - pre.amount);
  });
  return { ok: true, changes: [...deltas].filter(([, delta]) => delta !== 0n).map(([mint, delta]) => ({ mint, delta })) };
}
