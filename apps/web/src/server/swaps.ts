/**
 * What a swap is and what it costs (PLAN §6b): real tokens, traded against the bank at the live mainnet price.
 *
 * On devnet the wallet trades test tokens that stand for mainnet ones (tSOL is priced as SOL, the dollar token as
 * USDC), any one of them for any other. The bank — the fee payer — is the other side. One transaction moves what is
 * bought from the bank to the vault, what is sold from the vault to the bank and Lune's fee on from the bank to the
 * treasury, or none of it. The price is always Jupiter's at that moment, never what a caller says it was. Who may
 * make a swap is trading.ts.
 */
import { formatUnits, parseUnits, type ApprovalPayload, type Money } from "@lune/core/contracts";
import { DEVNET_TREASURY, type Swap } from "@lune/core/solana";
import { asSolanaAddress, type SolanaAddress } from "@lune/core/types";
import { db, tokens } from "@lune/db";
import { asc, eq } from "drizzle-orm";
import { ApiFailure } from "./http";
import { getMarketQuote, getPrices } from "./market";
import { chain, priceMint, tokenByMint, toToken, type TokenRow } from "./wallet";

/** The bank pays what a quote showed while the market is within 1% of it, either way: a stale or made-up quote is refused. */
const TOLERANCE_BPS = 100n;
/** Lune's fee on a swap in basis points of what is sold (10 = 0.1%), unless LUNE_FEE_BPS says otherwise. */
const DEFAULT_FEE_BPS = 10;
const MAX_FEE_BPS = 1000;

export function feeBps(): number {
  const bps = Number(process.env.LUNE_FEE_BPS ?? DEFAULT_FEE_BPS);
  if (!Number.isInteger(bps) || bps < 0 || bps > MAX_FEE_BPS) throw new Error(`LUNE_FEE_BPS must be a whole number from 0 to ${MAX_FEE_BPS}`);
  return bps;
}

const feeOf = (sold: bigint): bigint => (sold * BigInt(feeBps())) / 10_000n;

/** The bank passes the fee on to this wallet's token account for whatever is sold, which has to exist. Only devnet has a treasury of its own. */
function treasury(): SolanaAddress {
  const address = process.env.LUNE_TREASURY_ADDRESS ?? (chain().network === "devnet" ? DEVNET_TREASURY : undefined);
  if (!address) throw new Error("LUNE_TREASURY_ADDRESS is not set");
  return asSolanaAddress(address);
}

/** `sold` is everything that leaves the wallet, `fee` included; `bought` is what arrives. */
export type Trade = { sell: TokenRow; buy: TokenRow; sold: bigint; bought: bigint; fee: bigint; priceImpactPct: number; route: string };

export const money = (token: TokenRow, amount: bigint): Money => ({ token: toToken(token), amount: amount.toString() });
export const show = (token: Pick<TokenRow, "decimals" | "symbol">, amount: bigint) => `${formatUnits(amount, token.decimals)} ${token.symbol}`;

/** A token the bank trades: on this network, with a mainnet price to follow. */
export const tradable = (token: TokenRow) => token.network === chain().network && token.priceMint !== null;

/**
 * The tokens the AI key may sell on its own, named by the mainnet token each follows: SOL, BTC and ETH. Its role lets
 * it hand them to the bank and to nobody else (PLAN §6). Three, because that is what fits beside a passkey's
 * signature in the one instruction that writes the role; any other token it sells with the owner's signature.
 */
const AI_SELLS = ["So11111111111111111111111111111111111111112", "3NZ9JMVBmGAqocybic2c7LQCJScmgsAZ6vQqTDzcqmJh", "7vfCXTUXx5WJV5JADk17DUJ4ksgau7utNKj4b963voxs"];

/** Those tokens as this network has them, always in the same order: the owner signs the list as part of the AI's role. */
export async function aiSells(): Promise<SolanaAddress[]> {
  const known = await db.select().from(tokens).where(eq(tokens.network, chain().network)).orderBy(asc(tokens.mint));
  return AI_SELLS.flatMap((market) => known.find((token) => !token.isDefault && tradable(token) && priceMint(token) === market)?.mint ?? []);
}

/**
 * What `sold` of one token buys of another right now: Lune's fee comes off first, the rest trades at the mainnet
 * market price, by Jupiter's best route between the two tokens the pair stands for.
 */
export async function quoteTrade(sell: TokenRow, buy: TokenRow, sold: bigint): Promise<Trade> {
  const [from, to] = [priceMint(sell), priceMint(buy)];
  if (!tradable(sell) || !tradable(buy) || sell.id === buy.id || !from || !to) {
    throw new ApiFailure("invalid_request", `Lune cannot swap ${sell.symbol} for ${buy.symbol}. It trades the tokens that have a market price, one for another.`);
  }
  if (sold <= 0n) throw new ApiFailure("invalid_request", "The amount to swap must be more than zero.");
  const fee = feeOf(sold);
  const quote = await getMarketQuote(from, to, sold - fee).catch((error: unknown) => {
    console.warn("Swap quote failed", error);
    throw new ApiFailure("invalid_request", `There is no market quote for ${show(sell, sold)} → ${buy.symbol} right now.`);
  });
  if (quote.outAmount <= 0n) throw new ApiFailure("invalid_request", `${show(sell, sold)} is too little to trade.`);
  return { sell, buy, sold, bought: quote.outAmount, fee, priceImpactPct: quote.priceImpactPct, route: `${quote.route} · mainnet price, ${chain().network} tokens` };
}

/** A token's market price in USD: that of the mainnet token it stands for, and 1 for the dollar token. Undefined when the market has none. */
export async function priceOf(token: TokenRow): Promise<number | undefined> {
  if (token.isDefault) return 1;
  const market = priceMint(token);
  return market ? (await getPrices([market])).get(market)?.usd : undefined;
}

/** How much of a token `usd` dollars are worth at that price. */
export async function worthOf(token: TokenRow, usd: number): Promise<bigint> {
  const price = await priceOf(token);
  if (!price) throw new ApiFailure("invalid_request", `There is no market price for ${token.symbol} right now.`);
  return parseUnits((usd / price).toFixed(token.decimals), token.decimals);
}

/** What the two tokens are compared at to size a trade by what it buys: large enough that neither rounds away. */
const REFERENCE_USD = 1000;

/**
 * What buying exactly `bought` takes right now. The trade is priced at about that size and scaled to it, so what
 * arrives is the amount that was asked for, to the unit.
 */
export async function quoteBuy(sell: TokenRow, buy: TokenRow, bought: bigint): Promise<Trade> {
  const [ours, theirs] = await Promise.all([worthOf(sell, REFERENCE_USD), worthOf(buy, REFERENCE_USD)]);
  const near = await quoteTrade(sell, buy, theirs > 0n ? (bought * ours) / theirs : 0n);
  const sold = (near.sold * bought) / near.bought + 1n;
  return { ...near, sold, bought, fee: feeOf(sold) };
}

/** The trade at the amount that was shown — which the bank pays exactly — provided the market, priced just now, is still near it. */
export function honoured(market: Trade, shown: bigint): Trade {
  const gap = market.bought > shown ? market.bought - shown : shown - market.bought;
  if (gap * 10_000n > shown * TOLERANCE_BPS) throw new ApiFailure("conflict", "The price moved since this quote. Get a new one.");
  return { ...market, bought: shown };
}

export const toSwap = (trade: Trade): Swap => ({ sellMint: trade.sell.mint, sold: trade.sold, buyMint: trade.buy.mint, bought: trade.bought, fee: trade.fee, treasury: treasury() });

/** The swap an owner is about to sign, exactly as the approval shows it — priced again first, so an old request is not carried out at a price long gone. */
export async function swapToSign(payload: Extract<ApprovalPayload, { kind: "swap" }>): Promise<Swap> {
  const [sell, buy] = await Promise.all([tokenByMint(payload.sell.token.mint), tokenByMint(payload.buy.token.mint)]);
  const trade = honoured(await quoteTrade(sell, buy, BigInt(payload.sell.amount)), BigInt(payload.buy.amount));
  return toSwap({ ...trade, fee: BigInt(payload.fee?.amount ?? 0) });
}
