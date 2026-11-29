/**
 * Swap: trade one of the wallet's tokens for another — the "Swap" button, and what the agent's quote_swap / swap
 * tools use underneath.
 *
 *   GET  /api/swap/tokens   → SwapToken[]                      what can be traded, with the wallet's balances and USD prices
 *   POST /api/swap/quote    SwapQuoteRequest → SwapQuote
 *   POST /api/swap          SwapRequest → Approval (`swap`)    then prepare → sign → submit (approvals.ts)
 *
 * What a swap is today: real tokens on devnet, traded against Lune's own pool at the live mainnet price (Jupiter's
 * quote for the tokens they stand for). One transaction moves both sides and Lune's fee, or nothing. Any token on
 * the list swaps for any other: the main token (tUSD) need not be one of the two.
 *
 * The quoted amount is what arrives: the pool pays `buy` exactly. When it is signed the price is checked again, and
 * if the market has moved more than 1% from the quote the swap is refused (`conflict`) — ask for a new quote.
 * There is therefore no slippage setting.
 */
import { z } from "zod";
import { moneySchema, positiveBaseUnitsSchema, solanaAddressSchema, timestampSchema } from "./common";
import { holdingSchema, simulationSchema } from "./wallet";

/** A tradable token as a holding: what the wallet has of it (`amount`, "0" when none) and its USD price. `token.iconUrl` is its picture. */
export const swapTokenSchema = holdingSchema;
export type SwapToken = z.infer<typeof swapTokenSchema>;

export const swapQuoteRequestSchema = z.object({
  /** The token to sell and the token to buy: mints from GET /api/swap/tokens. */
  inputMint: solanaAddressSchema,
  outputMint: solanaAddressSchema,
  /** How much of the input token to sell, in its base units, Lune's fee included. */
  amount: positiveBaseUnitsSchema,
});
export type SwapQuoteRequest = z.infer<typeof swapQuoteRequestSchema>;

export const swapQuoteSchema = z.object({
  /** Opaque. Hand it to POST /api/swap before `expiresAt`. */
  quoteId: z.string(),
  /** Everything that leaves the wallet, `fee` included. */
  sell: moneySchema,
  /** What arrives in the wallet. */
  buy: moneySchema,
  /** The least the swap can pay out: it is refused rather than pay less. Equal to `buy` today (the pool pays the quote exactly). */
  minReceived: moneySchema,
  /** Lune's fee: part of `sell`, in the token being sold. */
  fee: moneySchema,
  /** The fee's rate in basis points (10 = 0.1%). */
  feeBps: z.number().int().nonnegative(),
  priceImpactPct: z.number(),
  /** Where the price comes from, for the "Route" line: "Jupiter via Orca · mainnet price, devnet tokens". */
  route: z.string(),
  /** What signing it will do. `ok: false` (with a `would_fail` warning) = the wallet does not hold enough to sell. */
  simulation: simulationSchema,
  expiresAt: timestampSchema,
});
export type SwapQuote = z.infer<typeof swapQuoteSchema>;

export const swapRequestSchema = z.object({ quoteId: z.string().min(1) });
export type SwapRequest = z.infer<typeof swapRequestSchema>;
