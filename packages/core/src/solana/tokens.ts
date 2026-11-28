/**
 * Plain SPL-token reads and transfers for any wallet address (a vault or a normal keypair wallet).
 */
import { createAssociatedTokenAccountIdempotentInstruction, createTransferInstruction, TOKEN_PROGRAM_ID } from "@solana/spl-token";
import { PublicKey, type Keypair } from "@solana/web3.js";
import { z } from "zod";
import { asSolanaAddress, asSolanaSignature, type SolanaAddress, type SolanaSignature } from "../types";
import { tokenAccountOf } from "./account";
import type { ChainContext } from "./context";
import { buildTransaction, describeFailure, sendTransaction, type ChainFailure, type TxOutcome } from "./tx";

export type TokenBalance = { mint: SolanaAddress; amount: bigint };

/** The part of the RPC's parsed token-account JSON we read. */
const parsedTokenAccountSchema = z.object({ mint: z.string(), tokenAmount: z.object({ amount: z.string() }) });

/** Every token the wallet holds, in base units. */
export async function getBalances(ctx: ChainContext, wallet: SolanaAddress): Promise<TokenBalance[]> {
  const { value } = await ctx.connection.getParsedTokenAccountsByOwner(new PublicKey(wallet), { programId: TOKEN_PROGRAM_ID });
  const totals = new Map<SolanaAddress, bigint>();
  for (const { account } of value) {
    const info = parsedTokenAccountSchema.parse(account.data.parsed.info);
    const mint = asSolanaAddress(info.mint);
    totals.set(mint, (totals.get(mint) ?? 0n) + BigInt(info.tokenAmount.amount));
  }
  return [...totals].map(([mint, amount]) => ({ mint, amount }));
}

export async function getBalance(ctx: ChainContext, wallet: SolanaAddress, mint: SolanaAddress): Promise<bigint> {
  return (await getBalances(ctx, wallet)).find((balance) => balance.mint === mint)?.amount ?? 0n;
}

export type HistoryItem = {
  signature: SolanaSignature;
  at: Date | null;
  /** Change of the wallet's balance of the token: negative = sent, positive = received, 0 for a refused transaction. */
  delta: bigint;
  /** Wallet on the other side of the transfer, when there is exactly one. */
  counterparty: SolanaAddress | null;
  /** Set when the transaction landed but a program refused it — e.g. an AI attempt outside its allowance. */
  failure: ChainFailure | null;
  /** Keys that signed the transaction (fee payer included) — tells an AI-key transfer from an owner's. */
  signers: SolanaAddress[];
};

/** Recent transactions that touched the wallet's token account for `mint`, newest first — refused ones included. */
export async function getHistory(
  ctx: ChainContext,
  wallet: SolanaAddress,
  mint: SolanaAddress,
  { limit = 10, before }: { limit?: number; before?: SolanaSignature } = {},
): Promise<HistoryItem[]> {
  const tokenAccount = tokenAccountOf(new PublicKey(mint), new PublicKey(wallet));
  const signatures = await ctx.connection.getSignaturesForAddress(tokenAccount, { limit, before });
  return Promise.all(
    signatures.map(async ({ signature, blockTime, err }): Promise<HistoryItem> => {
      const tx = await ctx.connection.getParsedTransaction(signature, { maxSupportedTransactionVersion: 0 });
      // Net change per owner for this mint, from the transaction's own pre/post token balances.
      const deltas = new Map<string, bigint>();
      for (const [sign, balances] of [[-1n, tx?.meta?.preTokenBalances], [1n, tx?.meta?.postTokenBalances]] as const) {
        for (const balance of balances ?? []) {
          if (balance.mint !== mint || !balance.owner) continue;
          deltas.set(balance.owner, (deltas.get(balance.owner) ?? 0n) + sign * BigInt(balance.uiTokenAmount.amount));
        }
      }
      const others = [...deltas].filter(([owner, delta]) => owner !== wallet && delta !== 0n);
      return {
        signature: asSolanaSignature(signature),
        at: blockTime ? new Date(blockTime * 1000) : null,
        delta: deltas.get(wallet) ?? 0n,
        counterparty: others.length === 1 && others[0] ? asSolanaAddress(others[0][0]) : null,
        failure: err ? describeFailure(err) : null,
        signers: (tx?.transaction.message.accountKeys ?? []).filter((key) => key.signer).map((key) => asSolanaAddress(key.pubkey.toBase58())),
      };
    }),
  );
}

/** Makes sure `holder` has a token account for `mint`, so it can be paid in it. The fee payer pays the rent. */
export async function ensureTokenAccount(ctx: ChainContext, holder: SolanaAddress, mint: SolanaAddress): Promise<void> {
  const [mintKey, owner] = [new PublicKey(mint), new PublicKey(holder)];
  const account = tokenAccountOf(mintKey, owner);
  if (await ctx.connection.getAccountInfo(account)) return;
  const tx = await buildTransaction(ctx, [createAssociatedTokenAccountIdempotentInstruction(ctx.feePayer.publicKey, account, owner, mintKey)]);
  tx.sign([ctx.feePayer]);
  const outcome = await sendTransaction(ctx, tx);
  if (outcome.status !== "confirmed") throw new Error(`Token account for ${mint} was not created: ${outcome.failure.message}`);
}

/**
 * A normal token transfer from a keypair wallet (the bank's faucet grants). Creates the recipient's token account
 * if missing. `to` is a WALLET address — for a smart account pass its vault.
 */
export async function sendTokens(ctx: ChainContext, from: Keypair, to: SolanaAddress, mint: SolanaAddress, amount: bigint): Promise<TxOutcome> {
  const mintKey = new PublicKey(mint);
  const recipient = new PublicKey(to);
  const destination = tokenAccountOf(mintKey, recipient);
  const tx = await buildTransaction(ctx, [
    createAssociatedTokenAccountIdempotentInstruction(ctx.feePayer.publicKey, destination, recipient, mintKey),
    createTransferInstruction(tokenAccountOf(mintKey, from.publicKey), destination, from.publicKey, amount),
  ]);
  tx.sign([ctx.feePayer, from]);
  return sendTransaction(ctx, tx);
}
