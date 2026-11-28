/**
 * Building and sending transactions. The fee payer pays for everything; users never need SOL.
 */
import { TransactionMessage, VersionedTransaction, type TransactionInstruction } from "@solana/web3.js";
import { z } from "zod";
import { asSolanaSignature, type SolanaSignature } from "../types";
import type { ChainContext } from "./context";

/** Why the chain refused a transaction, in the terms the product uses. */
export type ChainFailure = {
  /** `limit_exceeded` = over the AI key's on-chain allowance. */
  reason: "limit_exceeded" | "other";
  /** The RPC's raw error, e.g. `{"InstructionError":[1,"InsufficientFunds"]}`. */
  message: string;
};

export type TxOutcome =
  | { status: "confirmed"; signature: SolanaSignature }
  /** Landed on-chain and was rejected by a program — there is an explorer link to show. */
  | { status: "failed"; signature: SolanaSignature; failure: ChainFailure }
  /** Failed simulation and was never sent. */
  | { status: "rejected"; failure: ChainFailure };

const instructionErrorSchema = z.object({
  InstructionError: z.tuple([z.number(), z.union([z.string(), z.object({ Custom: z.number() })])]),
});

export function describeFailure(error: unknown): ChainFailure {
  const parsed = instructionErrorSchema.safeParse(error);
  // Swig reports an exceeded recurring token limit as the built-in InsufficientFunds. (A vault that is actually
  // short of tokens fails in the token program instead, with a custom code.)
  const overLimit = parsed.success && parsed.data.InstructionError[1] === "InsufficientFunds";
  return { reason: overLimit ? "limit_exceeded" : "other", message: JSON.stringify(error) };
}

/** An unsigned v0 transaction paid for by the fee payer. */
export async function buildTransaction(ctx: ChainContext, instructions: TransactionInstruction[]): Promise<VersionedTransaction> {
  const { blockhash } = await ctx.connection.getLatestBlockhash();
  const message = new TransactionMessage({ payerKey: ctx.feePayer.publicKey, recentBlockhash: blockhash, instructions });
  return new VersionedTransaction(message.compileToV0Message());
}

/** How often an unconfirmed transaction is looked up and broadcast again. */
const CONFIRM_INTERVAL_MS = 1500;
/** A blockhash lives for about a minute. Past this, with the RPC not even saying so, the wait is over. */
const GIVE_UP_AFTER_MS = 120_000;

/**
 * Sends a fully signed transaction and waits for confirmation.
 * By default a transaction that fails simulation is not sent (`rejected`, costs nothing). With `skipPreflight`
 * it is sent anyway, so a refusal by the program lands on-chain as a `failed` transaction with a signature.
 *
 * Confirmation is polled over plain HTTP and the transaction is re-broadcast until it lands or its blockhash
 * expires (about a minute): no websocket, so it behaves the same in a script, in `next dev` and in a serverless function.
 * Once it is broadcast the transaction may land whatever happens next, so a lookup that fails (a rate limit, a dropped
 * connection) is made again on the next round and never read as "not sent".
 */
export async function sendTransaction(
  ctx: ChainContext,
  tx: VersionedTransaction,
  { skipPreflight = false }: { skipPreflight?: boolean } = {},
): Promise<TxOutcome> {
  const { connection } = ctx;
  if (!skipPreflight) {
    const { value } = await connection.simulateTransaction(tx);
    if (value.err) return { status: "rejected", failure: describeFailure(value.err) };
  }
  const raw = tx.serialize();
  const broadcast = () => connection.sendRawTransaction(raw, { skipPreflight: true, maxRetries: 0 });
  const signature = asSolanaSignature(await broadcast());
  const lookup = <T>(answer: Promise<T>) => answer.catch(() => null);
  const giveUpAt = Date.now() + GIVE_UP_AFTER_MS;
  let lastValidBlockHeight: number | null = null;
  for (;;) {
    lastValidBlockHeight ??= (await lookup(connection.getLatestBlockhash()))?.lastValidBlockHeight ?? null;
    const status = (await lookup(connection.getSignatureStatuses([signature])))?.value[0];
    if (status?.confirmationStatus === "confirmed" || status?.confirmationStatus === "finalized") {
      return status.err ? { status: "failed", signature, failure: describeFailure(status.err) } : { status: "confirmed", signature };
    }
    const height = await lookup(connection.getBlockHeight());
    if ((height !== null && lastValidBlockHeight !== null && height > lastValidBlockHeight) || Date.now() > giveUpAt) {
      throw new Error(`Transaction ${signature} was not confirmed before its blockhash expired`);
    }
    await new Promise((resolve) => setTimeout(resolve, CONFIRM_INTERVAL_MS));
    if (!status) await broadcast().catch(() => undefined); // not seen yet: a dropped transaction is simply sent again
  }
}
