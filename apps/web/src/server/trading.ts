/**
 * Making a swap: quotes, and who may carry one out.
 *
 * The owner's own swap is quote → review → sign: the quote comes back to us as a signed id, which only code ever
 * carries. The agent's swap has no quote step and no id: it names two tokens and an amount, and the trade is priced
 * and carried out in one call (a model cannot be trusted to copy a long id back).
 *
 *   the owner, with the Swap button     → an approval they sign; the AI's allowance plays no part
 *   the AI sells the dollar token       → the AI key signs, inside its on-chain allowance; over it, the owner is asked
 *   (a buy)                               (a rule on the schedule is refused instead: nobody is there to ask)
 *   the AI sells a token its role names → the AI key signs, whatever the amount, and nothing comes out of the
 *   (swaps.ts: SOL, BTC, ETH)             allowance. On-chain the role lets that token go to the bank and nowhere
 *                                         else: the worst a stolen key can do with it is hand it to the bank.
 *   the AI sells any other token        → the owner is asked, a rule's sale too. The AI key cannot move it at all.
 */
import { createHmac, timingSafeEqual } from "node:crypto";
import type { ActionOutcome, SwapOrder } from "@lune/agent";
import { parseUnits, type Approval, type BalanceChange, type SwapQuote, type SwapQuoteRequest, type SwapRequest, type SwapToken, type Warning } from "@lune/core/contracts";
import { canSell, ensureTokenAccount, getBalance, simulateSwap, swapTokens } from "@lune/core/solana";
import { asSolanaAddress } from "@lune/core/types";
import { db, tokens } from "@lune/db";
import { inArray } from "drizzle-orm";
import { z } from "zod";
import { findApprovalRequest, requestApprovalOnce, type ApprovalRequest } from "./approvals";
import { ApiFailure, fromNow } from "./http";
import { findSent, preview, refused, sendWithAiKey, spendingRoom, toOutcome, warn, type Origin, type TransactionRow } from "./payments";
import { ownerSurface, type SessionContext } from "./session";
import { feeBps, honoured, money, quoteBuy, quoteTrade, show, toSwap, tradable, worthOf, type Trade } from "./swaps";
import { aiSigner, bankAddress, chain, findToken, loadWallet, readHoldings, toToken, type TokenRow, type WalletRow } from "./wallet";

const QUOTE_TTL_SECONDS = 60;
const HIGH_IMPACT_PCT = 1;

const changesOf = (trade: Trade): BalanceChange[] => [
  { token: toToken(trade.sell), delta: (-trade.sold).toString() },
  { token: toToken(trade.buy), delta: trade.bought.toString() },
];
const impactOf = (trade: Trade): Warning[] =>
  trade.priceImpactPct >= HIGH_IMPACT_PCT ? [warn("high_price_impact", "warning", `A trade this size moves the price by ${trade.priceImpactPct.toFixed(1)}%.`)] : [];

/** GET /api/swap/tokens: what the bank trades, with what the wallet holds of each. */
export async function listSwapTokens(userId: string): Promise<SwapToken[]> {
  const held = await readHoldings(await loadWallet(userId));
  return held.filter(({ token }) => tradable(token)).map(({ holding }) => holding);
}

// ── Quotes ───────────────────────────────────────────────────────────────────

/**
 * A quote as handed out and back. Its id is the quote itself with our signature under it, so the amounts and the
 * expiry that come back are the ones we gave — the 1% the market may move is not there for the asking. Even so the
 * trade is priced again before it is made.
 */
const quotedSchema = z.object({ sell: z.uuid(), buy: z.uuid(), sold: z.string().regex(/^\d+$/), bought: z.string().regex(/^\d+$/), expiresAt: z.iso.datetime() });
type Quoted = z.infer<typeof quotedSchema>;
const notAQuote = () => new ApiFailure("invalid_request", "This is not a quote id. Get a quote first.");

/** Signed with the server's sealing key, under a label of its own. */
function signatureOf(body: string): Buffer {
  const key = process.env.AI_KEY_ENCRYPTION_KEY;
  if (!key) throw new Error("AI_KEY_ENCRYPTION_KEY is not set");
  return createHmac("sha256", key).update(`lune:quote:${body}`).digest().subarray(0, 16);
}

function toQuoteId(quoted: Quoted): string {
  const body = Buffer.from(JSON.stringify(quoted)).toString("base64url");
  return `${body}.${signatureOf(body).toString("base64url")}`;
}

function parseQuote(quoteId: string): Quoted {
  const [body = "", signed = ""] = quoteId.split(".");
  const [given, ours] = [Buffer.from(signed, "base64url"), signatureOf(body)];
  if (given.length !== ours.length || !timingSafeEqual(given, ours)) throw notAQuote();
  return quotedSchema.parse(JSON.parse(Buffer.from(body, "base64url").toString())); // what we signed is what we wrote
}

async function toQuote(wallet: WalletRow, trade: Trade): Promise<SwapQuote> {
  const held = await getBalance(chain(), wallet.vaultAddress, trade.sell.mint);
  const enough = trade.sold <= held;
  const expiresAt = fromNow(QUOTE_TTL_SECONDS);
  const [buy, fee] = [money(trade.buy, trade.bought), money(trade.sell, trade.fee)];
  return {
    quoteId: toQuoteId({ sell: trade.sell.id, buy: trade.buy.id, sold: trade.sold.toString(), bought: trade.bought.toString(), expiresAt }),
    sell: money(trade.sell, trade.sold),
    buy,
    minReceived: buy,
    fee,
    feeBps: feeBps(),
    priceImpactPct: trade.priceImpactPct,
    route: trade.route,
    simulation: {
      ok: enough,
      changes: changesOf(trade),
      warnings: [...impactOf(trade), ...(enough ? [] : [warn("would_fail", "danger", `You only hold ${show(trade.sell, held)}.`)])],
      error: enough ? null : "insufficient funds",
      fees: { network: "sponsored", lune: fee },
    },
    expiresAt,
  };
}

/** POST /api/swap/quote. */
export async function quoteSwap(userId: string, { inputMint, outputMint, amount }: SwapQuoteRequest): Promise<SwapQuote> {
  const wallet = await loadWallet(userId);
  const known = await db.select().from(tokens).where(inArray(tokens.mint, [inputMint, outputMint]));
  const [sell, buy] = [inputMint, outputMint].map((mint) => known.find((token) => token.mint === mint && token.network === wallet.network));
  if (!sell || !buy) throw new ApiFailure("invalid_request", "The wallet does not know this token.");
  return toQuote(wallet, await quoteTrade(sell, buy, BigInt(amount)));
}

// ── The agent's swaps: by name and amount ────────────────────────────────────

/** The two tokens of a swap the agent was asked for, by the names the user gave them. */
async function tokensOf(userId: string, order: SwapOrder): Promise<[TokenRow, TokenRow]> {
  const [sell, buy] = await Promise.all([findToken(userId, order.sell), findToken(userId, order.buy)]);
  if (!sell || !buy) throw new ApiFailure("invalid_request", `The wallet does not know a token called "${sell ? order.buy : order.sell}".`);
  return [sell, buy];
}

/** A decimal amount in a token's base units. Digits finer than the token has are dropped: a model may well send some. */
const unitsOf = (token: TokenRow, amount: string): bigint => parseUnits(amount.replace(new RegExp(`(\\.\\d{${token.decimals}})\\d+$`), "$1"), token.decimals);

/** That swap priced now. Its amount is of the token sold, of the token bought, or a worth in US dollars of the token sold. */
async function priceOrder(sell: TokenRow, buy: TokenRow, { amount, amountIn }: SwapOrder): Promise<Trade> {
  if (amountIn === "buy") return quoteBuy(sell, buy, unitsOf(buy, amount));
  return quoteTrade(sell, buy, amountIn === "usd" ? await worthOf(sell, Number(amount)) : unitsOf(sell, amount));
}

/** The agent's quote, for "how much would I get": nothing is traded, and its swap does not need one first. */
export async function quoteSwapNamed(userId: string, order: SwapOrder): Promise<SwapQuote> {
  const [wallet, [sell, buy]] = await Promise.all([loadWallet(userId), tokensOf(userId, order)]);
  return toQuote(wallet, await priceOrder(sell, buy, order));
}

/** A swap the AI key sent, as the chat's receipt. The amounts are the ones on our record of the transaction: what was traded. */
const toReceipt = (row: TransactionRow, sell: TokenRow, buy: TokenRow): ActionOutcome =>
  toOutcome(row, money(sell, row.amount ?? 0n), null, { bought: money(buy, row.boughtAmount ?? 0n), fee: money(sell, row.feeAmount ?? 0n) });

async function readQuote(quoteId: string) {
  const quoted = parseQuote(quoteId);
  const rows = await db.select().from(tokens).where(inArray(tokens.id, [quoted.sell, quoted.buy]));
  const sell = rows.find((token) => token.id === quoted.sell);
  const buy = rows.find((token) => token.id === quoted.buy);
  if (!sell || !buy) throw notAQuote();
  return { sell, buy, sold: BigInt(quoted.sold), bought: BigInt(quoted.bought), expiresAt: quoted.expiresAt };
}

/** The quoted trade as it can be made now: priced again, and refused when the quote is too old or the market has left it behind. */
async function tradeOf(quote: Awaited<ReturnType<typeof readQuote>>): Promise<Trade> {
  if (Date.parse(quote.expiresAt) < Date.now()) throw new ApiFailure("conflict", "This quote expired. Get a new one.");
  return honoured(await quoteTrade(quote.sell, quote.buy, quote.sold), quote.bought);
}

// ── Swaps ────────────────────────────────────────────────────────────────────

/**
 * Puts a swap to the owner. The vault's account for the token it buys is opened now (the fee payer pays), so that
 * the swap itself needs one signature and fits one transaction.
 */
async function fileSwap(wallet: WalletRow, trade: Trade, request: Pick<ApprovalRequest, "reason" | "requestedVia" | "agentRunId" | "requestKey">, warnings: Warning[]): Promise<Approval> {
  await ensureTokenAccount(chain(), wallet.vaultAddress, trade.buy.mint);
  const swap = toSwap(trade);
  const fee = money(trade.sell, trade.fee);
  return requestApprovalOnce({
    ...request,
    userId: wallet.userId,
    walletId: wallet.id,
    payload: { kind: "swap", sell: money(trade.sell, trade.sold), buy: money(trade.buy, trade.bought), fee, priceImpactPct: trade.priceImpactPct, route: trade.route },
    simulation: await preview(wallet, (device) => simulateSwap(chain(), wallet.accountAddress, device, swap), changesOf(trade), fee, [...impactOf(trade), ...warnings]),
  });
}

/** POST /api/swap: the owner's own swap, from a quote they were shown. */
export async function requestSwap(session: SessionContext, { quoteId }: SwapRequest): Promise<Approval> {
  const requestedVia = ownerSurface(session);
  const wallet = await loadWallet(session.userId);
  const trade = await tradeOf(await readQuote(quoteId));
  const held = await getBalance(chain(), wallet.vaultAddress, trade.sell.mint);
  if (trade.sold > held) throw new ApiFailure("invalid_request", `You hold ${show(trade.sell, held)}, less than this swap.`);
  return fileSwap(wallet, trade, { reason: null, requestedVia }, []);
}

/** The agent's `swap` tool: prices the swap the user asked for and carries it out in the same call, as far as the AI may. */
export async function swapAsAgent(userId: string, { idempotencyKey, ...order }: SwapOrder & { idempotencyKey: string }, origin: Origin): Promise<ActionOutcome> {
  const [[sell, buy], earlier, filed] = await Promise.all([tokensOf(userId, order), findSent(userId, idempotencyKey), findApprovalRequest(userId, idempotencyKey)]);
  if (earlier) return toReceipt(earlier, sell, buy);
  if (filed) return { kind: "approval_required", approval: filed };
  return settleTrade(userId, await priceOrder(sell, buy, order), idempotencyKey, origin);
}

/** Whether the AI key may sell a token without the owner: its role, as the chain has it, lets that token go to the bank. */
async function sellsAlone(wallet: WalletRow, token: TokenRow): Promise<boolean> {
  const ai = await aiSigner(wallet.id);
  return canSell(chain(), wallet.accountAddress, asSolanaAddress(ai.publicKey), token.mint);
}

/** Carries out a trade priced by `quoteTrade` on the AI's behalf: with the AI key where the chain lets it, otherwise by asking the owner. */
export async function settleTrade(userId: string, trade: Trade, idempotencyKey: string, origin: Origin): Promise<ActionOutcome> {
  const wallet = await loadWallet(userId);
  const sold = money(trade.sell, trade.sold);
  // Selling the dollar token is spending, which the allowance counts. Any other token the AI key sells freely or cannot move.
  const spending = trade.sell.isDefault;
  const [held, room, alone] = await Promise.all([
    getBalance(chain(), wallet.vaultAddress, trade.sell.mint),
    spending ? spendingRoom(wallet, trade.sell) : null,
    spending ? false : sellsAlone(wallet, trade.sell),
  ]);
  if (trade.sold > held) return refused("other", `The wallet holds ${show(trade.sell, held)}, less than this trade.`, sold, null);

  if (spending ? room !== null && trade.sold <= room.remaining : alone) {
    await ensureTokenAccount(chain(), wallet.vaultAddress, trade.buy.mint);
    const swap = toSwap(trade);
    const record = { kind: "swap", direction: "outgoing", signer: "ai_agent", tokenId: trade.sell.id, amount: trade.sold, counterpartyAddress: bankAddress(), boughtTokenId: trade.buy.id, boughtAmount: trade.bought, feeAmount: trade.fee } as const;
    const attempt = { mint: trade.sell.mint, to: bankAddress(), injectionSuspected: false };
    const row = await sendWithAiKey(wallet, { idempotencyKey, agentRunId: origin.agentRunId }, record, attempt, (aiKey, beforeSend) => swapTokens(chain(), { ...swap, account: wallet.accountAddress, aiKey, beforeSend }));
    return toReceipt(row, trade.sell, trade.buy);
  }

  if (!spending) {
    const approval = await fileSwap(wallet, trade, { reason: `selling ${trade.sell.symbol} takes your signature`, requestedVia: origin.unattended ? "system" : "chat", agentRunId: origin.agentRunId, requestKey: idempotencyKey }, []);
    return { kind: "approval_required", approval };
  }
  const over = room ? `Over what the AI may still spend today (${show(trade.sell, room.remaining)}).` : "The AI has no spending allowance yet.";
  if (origin.unattended) return refused("limit_exceeded", over, sold, null);
  const approval = await fileSwap(wallet, trade, { reason: "over the daily allowance", requestedVia: "chat", agentRunId: origin.agentRunId, requestKey: idempotencyKey }, [warn("exceeds_allowance", "warning", over)]);
  return { kind: "approval_required", approval };
}
