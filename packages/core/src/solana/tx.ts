/**
 * Building and sending transactions. The fee payer pays for everything; users never need SOL.
 */
import { SendTransactionError, TransactionMessage, VersionedTransaction, type SignatureStatus, type TransactionInstruction } from "@solana/web3.js";
import { z } from "zod";
import { asSolanaSignature, base58Encode, type SolanaSignature } from "../types";
import type { ChainContext } from "./context";

/** Why the chain refused a transaction, in the terms the product uses. */
export type ChainFailure = {
  /** `limit_exceeded` = over the AI key's on-chain allowance. */
  reason: "limit_exceeded" | "other";
  /**
   * The smart account itself said no: over the key's limit, or something its role does not allow. Anything else
   * (the other side short of a token, a stale blockhash) is a transaction that failed, not one that was refused.
   */
  refused: boolean;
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
  const code = parsed.success ? parsed.data.InstructionError[1] : null;
  // Swig reports an exceeded recurring token limit as the built-in InsufficientFunds. (A vault that is actually
  // short of tokens fails in the token program instead, with a custom code.)
  const overLimit = code === "InsufficientFunds";
  // What a role may not do, Swig numbers from 3000: 3006 no permission for it, 3010 not its authorities to manage,
  // 3011 / 3031 / 3032 over a token limit. The token program's own codes are all below 100.
  const notPermitted = typeof code === "object" && code !== null && code.Custom >= 3000 && code.Custom < 4000;
  return { reason: overLimit ? "limit_exceeded" : "other", refused: overLimit || notPermitted, message: JSON.stringify(error) };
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
 * A transaction that went out and was not seen to confirm. `expired` = its blockhash is past and the chain has no
 * trace of it: it did not land and never will. Otherwise nobody knows yet: it may have landed, or still may, so
 * nothing must be sent in its place before its signature has been looked up again (`findOutcome`).
 */
export class UnconfirmedError extends Error {
  constructor(
    readonly signature: SolanaSignature,
    readonly expired: boolean,
  ) {
    super(expired ? `Transaction ${signature} was not confirmed before its blockhash expired` : `Transaction ${signature} was sent, and whether it landed is not known yet`);
  }
}

export type SendOptions = {
  skipPreflight?: boolean;
  /**
   * Told the transaction's signature once it has passed simulation and before it is broadcast: the moment to write
   * it down, so that a crash or a lost answer cannot leave a sent transaction that nobody has a record of.
   */
  beforeSend?: (signature: SolanaSignature) => Promise<void>;
};

/** The outcome of a transaction that is on-chain. */
export type LandedOutcome = Exclude<TxOutcome, { status: "rejected" }>;

/** What a status the RPC reports says about a transaction; null while it is not confirmed. */
function settled(signature: SolanaSignature, status: SignatureStatus | null | undefined): LandedOutcome | null {
  if (status?.confirmationStatus !== "confirmed" && status?.confirmationStatus !== "finalized") return null;
  return status.err ? { status: "failed", signature, failure: describeFailure(status.err) } : { status: "confirmed", signature };
}

/** What became of a transaction sent earlier, by the chain's own history. Null = it is not there (or not confirmed yet). */
export async function findOutcome(ctx: ChainContext, signature: SolanaSignature): Promise<LandedOutcome | null> {
  const { value } = await ctx.connection.getSignatureStatuses([signature], { searchTransactionHistory: true });
  return settled(signature, value[0]);
}

/**
 * Sends a fully signed transaction and waits for confirmation.
 * By default a transaction that fails simulation is not sent (`rejected`, costs nothing). With `skipPreflight`
 * it is sent anyway, so a refusal by the program lands on-chain as a `failed` transaction with a signature.
 *
 * Confirmation is polled over plain HTTP and the transaction is re-broadcast until it lands or its blockhash
 * expires (about a minute): no websocket, so it behaves the same in a script, in `next dev` and in a serverless function.
 * Once it is broadcast the transaction may land whatever happens next, so a request that fails (a rate limit, a dropped
 * connection) is made again on the next round and never read as "not sent" — the first broadcast included. When the
 * wait is over without a confirmation, the chain's history is asked one last time; what is still unknown then is
 * thrown as an `UnconfirmedError`, which says whether the transaction can still land.
 */
export async function sendTransaction(ctx: ChainContext, tx: VersionedTransaction, { skipPreflight = false, beforeSend }: SendOptions = {}): Promise<TxOutcome> {
  const { connection } = ctx;
  if (!skipPreflight) {
    const { value } = await connection.simulateTransaction(tx);
    if (value.err) return { status: "rejected", failure: describeFailure(value.err) };
  }
  // A transaction's signature is its fee payer's, and that one is on it already: known before anything is sent.
  const [signed] = tx.signatures;
  if (!signed) throw new Error("The transaction is not signed");
  const signature = asSolanaSignature(base58Encode(signed));
  await beforeSend?.(signature);
  const raw = tx.serialize();
  const broadcast = () => connection.sendRawTransaction(raw, { skipPreflight: true, maxRetries: 0 });
  await broadcast().catch((error: unknown) => {
    // A node that answers with a refusal (a bad signature, a malformed transaction) has not passed it on: nothing
    // was sent. An answer that never came says nothing either way, so the wait below goes on.
    if (error instanceof SendTransactionError) throw error;
  });
  const lookup = <T>(answer: Promise<T>) => answer.catch(() => null);
  const giveUpAt = Date.now() + GIVE_UP_AFTER_MS;
  let lastValidBlockHeight: number | null = null;
  for (;;) {
    lastValidBlockHeight ??= (await lookup(connection.getLatestBlockhash()))?.lastValidBlockHeight ?? null;
    const status = (await lookup(connection.getSignatureStatuses([signature])))?.value[0];
    const outcome = settled(signature, status);
    if (outcome) return outcome;
    const height = await lookup(connection.getBlockHeight());
    const expired = height !== null && lastValidBlockHeight !== null && height > lastValidBlockHeight;
    if (expired || Date.now() > giveUpAt) {
      // "Not seen" a moment ago is not "never landed": one last look, this time through the chain's history too.
      const last = await lookup(connection.getSignatureStatuses([signature], { searchTransactionHistory: true }));
      const final = settled(signature, last?.value[0]);
      if (final) return final;
      throw new UnconfirmedError(signature, expired && last !== null && !last.value[0]);
    }
    await new Promise((resolve) => setTimeout(resolve, CONFIRM_INTERVAL_MS));
    if (!status) await broadcast().catch(() => undefined); // not seen yet: a dropped transaction is simply sent again
  }
}
