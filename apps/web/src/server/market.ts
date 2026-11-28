/**
 * Mainnet market data from Jupiter (keyless; set JUPITER_API_KEY for a higher rate limit): USD prices by mint and
 * swap quotes. Used to value what a wallet holds and to price its swaps — never to move anything.
 */
import { z } from "zod";

const TIMEOUT_MS = 10_000;
const PRICE_TTL_MS = 30_000;

async function jupiter<Schema extends z.ZodType>(path: string, schema: Schema): Promise<z.output<Schema>> {
  const key = process.env.JUPITER_API_KEY;
  const response = await fetch(`${key ? "https://api.jup.ag" : "https://lite-api.jup.ag"}${path}`, {
    headers: { accept: "application/json", ...(key ? { "x-api-key": key } : {}) },
    signal: AbortSignal.timeout(TIMEOUT_MS),
  });
  if (!response.ok) throw new Error(`Jupiter answered ${response.status} for ${path.split("?")[0]}`);
  const body: unknown = await response.json();
  return schema.parse(body);
}

export type Price = { usd: number; change24hPct: number | null };
const pricesSchema = z.record(z.string(), z.object({ usdPrice: z.number(), priceChange24h: z.number().nullish() }));
const prices = new Map<string, { at: number; price: Price }>();

/** USD price and 24h change per mainnet mint. A mint Jupiter cannot price, or an outage, simply leaves it out. */
export async function getPrices(mints: readonly string[]): Promise<Map<string, Price>> {
  const stale = mints.filter((mint) => (prices.get(mint)?.at ?? 0) < Date.now() - PRICE_TTL_MS);
  if (stale.length) {
    const fetched = await jupiter(`/price/v3?ids=${stale.join(",")}`, pricesSchema).catch((error: unknown) => {
      console.warn("Price lookup failed", error);
      return {};
    });
    for (const [mint, { usdPrice, priceChange24h }] of Object.entries(fetched)) prices.set(mint, { at: Date.now(), price: { usd: usdPrice, change24hPct: priceChange24h ?? null } });
  }
  return new Map(
    mints.flatMap((mint) => {
      const known = prices.get(mint);
      return known ? [[mint, known.price] as const] : [];
    }),
  );
}

const quoteSchema = z.object({
  outAmount: z.string().regex(/^\d+$/),
  priceImpactPct: z.coerce.number(),
  routePlan: z.array(z.object({ swapInfo: z.object({ label: z.string().optional() }) })),
});
export type MarketQuote = { outAmount: bigint; priceImpactPct: number; route: string };

/** What `amount` (base units) of one mainnet token buys of another right now, by Jupiter's best route. */
export async function getMarketQuote(inputMint: string, outputMint: string, amount: bigint): Promise<MarketQuote> {
  const quote = await jupiter(`/swap/v1/quote?inputMint=${inputMint}&outputMint=${outputMint}&amount=${amount}&slippageBps=50`, quoteSchema);
  const venues = [...new Set(quote.routePlan.flatMap(({ swapInfo }) => (swapInfo.label ? [swapInfo.label] : [])))];
  // Jupiter reports the impact as a fraction (0.018 = 1.8%).
  return { outAmount: BigInt(quote.outAmount), priceImpactPct: quote.priceImpactPct * 100, route: venues.length ? `Jupiter via ${venues.join(" → ")}` : "Jupiter" };
}
