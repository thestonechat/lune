/**
 * What a swap is and what it costs (PLAN §6b): real tokens, traded against the bank at the live mainnet price.
 *
 * On devnet the wallet trades its dollar token against test tokens that stand for mainnet ones (tSOL is priced as
 * SOL). The bank — the fee payer — is the other side. One transaction moves what is sold from the vault to the bank,
 * Lune's fee from the vault to the treasury and what is bought from the bank to the vault, or none of it. The price
 * is always Jupiter's at that moment, never what a caller says it was. Who may make a swap is trading.ts.
 */
import { formatUnits, type ApprovalPayload, type Money } from "@lune/core/contracts";
import { DEVNET_TREASURY, type Swap } from "@lune/core/solana";
import { asSolanaAddress, type SolanaAddress } from "@lune/core/types";
import { ApiFailure } from "./http";
import { getMarketQuote } from "./market";
import { chain, defaultToken, priceMint, tokenByMint, toToken, type TokenRow } from "./wallet";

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

/** The fee is paid into this wallet's token account for whatever is sold, which has to exist. Only devnet has a treasury of its own. */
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
 * What `sold` of one token buys of the other right now: Lune's fee comes off first, the rest trades at the mainnet
 * market price. One side must be the wallet's dollar token.
 */
export async function quoteTrade(sell: TokenRow, buy: TokenRow, sold: bigint): Promise<Trade> {
  const [from, to] = [priceMint(sell), priceMint(buy)];
  if (!tradable(sell) || !tradable(buy) || sell.isDefault === buy.isDefault || !from || !to) {
    const dollar = await defaultToken();
    throw new ApiFailure("invalid_request", `Lune trades ${dollar.symbol} against tokens such as SOL. It cannot swap ${sell.symbol} for ${buy.symbol}.`);
  }
  if (sold <= 0n) throw new ApiFailure("invalid_request", "The amount to swap must be more than zero.");
  const fee = (sold * BigInt(feeBps())) / 10_000n;
  const quote = await getMarketQuote(from, to, sold - fee).catch((error: unknown) => {
    console.warn("Swap quote failed", error);
    throw new ApiFailure("invalid_request", `There is no market quote for ${show(sell, sold)} → ${buy.symbol} right now.`);
  });
  if (quote.outAmount <= 0n) throw new ApiFailure("invalid_request", `${show(sell, sold)} is too little to trade.`);
  return { sell, buy, sold, bought: quote.outAmount, fee, priceImpactPct: quote.priceImpactPct, route: `${quote.route} · mainnet price, ${chain().network} tokens` };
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
