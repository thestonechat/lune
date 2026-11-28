/**
 * Market: a token's price over time, for its detail screen.
 *
 *   GET /api/market/:mint/history?range=1h|1d|1w|1m   → TokenHistory
 *
 * `:mint` is the wallet's own token (tSOL on devnet): its price follows the mainnet token it stands for, so the series
 * is that token's mainnet USD price. Public market data, cached for about a minute.
 */
import { z } from "zod";

export const historyRangeSchema = z.enum(["1h", "1d", "1w", "1m"]);
export type HistoryRange = z.infer<typeof historyRangeSchema>;

/** One price sample. `t` = unix milliseconds. */
export const pricePointSchema = z.object({ t: z.number(), price: z.number() });
export type PricePoint = z.infer<typeof pricePointSchema>;

export const tokenHistorySchema = z.object({
  range: historyRangeSchema,
  /** Oldest first; the last point is the current price. */
  points: z.array(pricePointSchema),
  /** Percent change over the range (first point → last). */
  change: z.number(),
  high: z.number(),
  low: z.number(),
  /** The current USD price and its 24h change, as the wallet values the token. */
  priceUsd: z.number(),
  change24hPct: z.number().nullable(),
});
export type TokenHistory = z.infer<typeof tokenHistorySchema>;
