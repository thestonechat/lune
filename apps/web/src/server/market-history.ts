/**
 * GET /api/market/:mint/history: a wallet token's USD price over time, from the mainnet token it stands for
 * (tSOL → SOL, tUSD → USDC). Public market data: the agent's history lookup and `getPrices` cache it per process.
 */
import { getPriceHistory, type PriceRange } from "@lune/agent";
import type { HistoryRange, TokenHistory } from "@lune/core/contracts";
import { isSolanaAddress } from "@lune/core/types";
import { db, tokens } from "@lune/db";
import { eq } from "drizzle-orm";
import { ApiFailure } from "./http";
import { getPrices } from "./market";
import { priceMint } from "./wallet";

const AGENT_RANGE: Record<HistoryRange, PriceRange> = { "1h": "1h", "1d": "24h", "1w": "7d", "1m": "30d" };

export async function readTokenHistory(mint: string, range: HistoryRange): Promise<TokenHistory> {
  if (!isSolanaAddress(mint)) throw new ApiFailure("invalid_request", "This is not a token address.");
  const [token] = await db.select().from(tokens).where(eq(tokens.mint, mint));
  const market = token && priceMint(token);
  if (!market) throw new ApiFailure("not_found", "This token has no market price.");

  const [history, prices] = await Promise.all([
    getPriceHistory(market, AGENT_RANGE[range]).catch(() => {
      throw new ApiFailure("not_found", "No price history for this token right now.");
    }),
    getPrices([market]),
  ]);
  // The dollar token counts as exactly 1 USD everywhere in the wallet; keep its header the same.
  const now = token.isDefault ? { usd: 1, change24hPct: 0 } : prices.get(market);
  const points = history.points.map(({ t, priceUsd }) => ({ t, price: priceUsd }));
  const last = points.at(-1);
  // End the line on the live price, so the chart's last point is the price the header shows (the dollar token's
  // fixed 1 USD is not a market price: its line stays the one it follows).
  if (now && last && !token.isDefault && Date.now() > last.t) points.push({ t: Date.now(), price: now.usd });
  const first = points[0];
  const end = points.at(-1);
  if (!first || !end) throw new ApiFailure("not_found", "No price history for this token right now.");

  const values = points.map((point) => point.price);
  return {
    range,
    points,
    change: (end.price / first.price - 1) * 100,
    high: Math.max(...values),
    low: Math.min(...values),
    priceUsd: now?.usd ?? end.price,
    change24hPct: now?.change24hPct ?? null,
  };
}
