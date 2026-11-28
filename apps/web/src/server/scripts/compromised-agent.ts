/**
 * Demo: "what if the AI's key is stolen?" Uses a wallet's AI key the way an attacker would — no server rules, no
 * simulation — and tries to send the wallet's WHOLE balance to an attacker address, then every other token it holds.
 * The on-chain daily allowance refuses the first. The rest the key can at most hand to Lune's bank (that is how the
 * AI sells), never to an address of the attacker's; each refused transaction lands on-chain (link printed) and shows
 * up in the activity feed as blocked.
 *
 *   cd apps/web && bun --env-file=../../.env src/server/scripts/compromised-agent.ts <wallet address> [attacker address]
 *
 * Not reachable over HTTP on purpose. Moves nothing unless the allowance fails to hold (then it exits with code 1).
 */
import { formatUnits } from "@lune/core/contracts";
import { explorerUrl, getAllowance, getBalance, getBalances, openKeypair, sendTokens, transferToken } from "@lune/core/solana";
import { asSolanaAddress, type SolanaAddress } from "@lune/core/types";
import { db, tokens, wallets } from "@lune/db";
import { eq, or } from "drizzle-orm";
import { logBlocked } from "../activity";
import { aiSigner, chain, defaultToken } from "../wallet";

/** A throwaway address nobody holds the key to. */
const ATTACKER = "F9ZaWorBypymnUaVuEx517TXjU8BNWKKSZoL7B3s8ryA";

const [target, attacker = ATTACKER] = process.argv.slice(2);
if (!target) throw new Error("Usage: compromised-agent.ts <wallet address> [attacker address]");

const ctx = chain();
const address = asSolanaAddress(target);
const [wallet] = await db.select().from(wallets).where(or(eq(wallets.vaultAddress, address), eq(wallets.accountAddress, address)));
if (!wallet) throw new Error(`No wallet with address ${target}`);

const token = await defaultToken();
const show = (amount: bigint) => `${formatUnits(amount, token.decimals)} ${token.symbol}`;
const signer = await aiSigner(wallet.id);
if (!signer.secretCiphertext) throw new Error("The wallet's AI key has no stored secret");
const aiKey = await openKeypair(signer.secretCiphertext);
const allowance = await getAllowance(ctx, wallet.accountAddress, asSolanaAddress(signer.publicKey), token.mint);
if (!allowance) throw new Error("The AI key has no allowance on this wallet yet — approve the allowance first");

let balance = await getBalance(ctx, wallet.vaultAddress, token.mint);
if (balance <= allowance.remaining) {
  // The demo needs more in the wallet than the AI may spend, otherwise "everything" is inside the allowance.
  const topUp = allowance.remaining - balance + allowance.perPeriod;
  console.log(`Wallet holds ${show(balance)}, not more than the AI's remaining allowance: adding ${show(topUp)} from the demo bank.`);
  const sent = await sendTokens(ctx, ctx.feePayer, wallet.vaultAddress, token.mint, topUp);
  if (sent.status !== "confirmed") throw new Error(`Top-up failed: ${sent.failure.message}`);
  balance += topUp;
}

console.log(`Wallet ${wallet.vaultAddress} holds ${show(balance)}. The AI key may spend ${show(allowance.remaining)} more today.`);

/** Sends `amount` of a token to the attacker with the stolen key, straight to the chain. Comes back only if the chain refused. */
async function steal(mint: SolanaAddress, amount: bigint, what: string) {
  console.log(`Stolen AI key → sending ${what} to ${attacker}, skipping every server check…`);
  const outcome = await transferToken(ctx, { account: wallet.accountAddress, aiKey, mint, to: asSolanaAddress(attacker), amount, skipPreflight: true });
  if (outcome.status === "confirmed") {
    console.error(`NOT BLOCKED — the transfer went through: ${explorerUrl("tx", outcome.signature, ctx.network)}`);
    process.exit(1);
  }
  const signature = outcome.status === "failed" ? outcome.signature : null;
  await logBlocked(wallet.userId, { reason: outcome.failure.reason, blockedBy: "chain", mint, amount: amount.toString(), to: asSolanaAddress(attacker), signature, errorMessage: outcome.failure.message, injectionSuspected: false });
  console.log(`Blocked by the chain (${outcome.failure.reason}): ${outcome.failure.message}`);
  if (signature) console.log(`Refused transaction: ${explorerUrl("tx", signature, ctx.network)}`);
}

await steal(token.mint, balance, show(balance));
// The key's allowance is in the main token. Anything else the wallet holds it can hand to the bank at most: no other address.
const known = await db.select().from(tokens);
for (const held of await getBalances(ctx, wallet.vaultAddress)) {
  const other = known.find((entry) => entry.mint === held.mint);
  if (held.mint !== token.mint && held.amount > 0n) await steal(held.mint, held.amount, `${other ? formatUnits(held.amount, other.decimals) : held.amount} ${other?.symbol ?? held.mint}`);
}
console.log(`Balance after: ${show(await getBalance(ctx, wallet.vaultAddress, token.mint))}`);
process.exit(0);
