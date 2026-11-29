/**
 * Mainnet market data, read-only and keyless.
 *   token info (price, 24h change, liquidity, DEX buy/sell flows, safety audit): Jupiter Tokens API → DexScreener
 *   price history: Jupiter charts → CoinGecko
 * Jupiter's keyless tier allows ~5 requests / 10s per IP, so one cached token lookup feeds every tool and widget.
 * Set JUPITER_API_KEY (free at portal.jup.ag) for a higher limit.
 */
import { isSolanaAddress } from "@lune/core/types";
import { z } from "zod";
import type { MarketToken, PriceRange } from "../widgets";
import { cached } from "./cache";
import { fetchJson } from "./http";

const SOL_MINT = "So11111111111111111111111111111111111111112";
const WBTC_MINT = "3NZ9JMVBmGAqocybic2c7LQCJScmgsAZ6vQqTDzcqmJh";
const WETH_MINT = "7vfCXTUXx5WJV5JADk17DUJ4ksgau7utNKj4b963voxs";
const USDC_MINT = "EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v";
const JUP_MINT = "JUPyiwrYJFskUPiHa7hkeR8VUtAeFoSYbKedZNsDvCN";
const BONK_MINT = "DezXAZ8z7PnrnRJjz3wXBoRgixCa6xjnB7YaB1pPB263";

/** Majors resolve without a search, which also keeps look-alike tickers out. */
const KNOWN_MINTS: Record<string, string> = {
  sol: SOL_MINT,
  solana: SOL_MINT,
  usdc: USDC_MINT,
  usdt: "Es9vMFrzaCERmJfrF4H2FYD4KCoNkY11McCe8BenwNYB",
  jup: JUP_MINT,
  jupiter: JUP_MINT,
  bonk: BONK_MINT,
  wif: "EKpQGSJtjMFqKZ9KQanSqYXRcF8fBopzLHYxdM65zcjm",
  btc: WBTC_MINT,
  bitcoin: WBTC_MINT,
  wbtc: WBTC_MINT,
  eth: WETH_MINT,
  ethereum: WETH_MINT,
  weth: WETH_MINT,
  // The wallet's own test tokens (devnet) have no market: each is priced as the mainnet token it stands for
  // (`tokens.price_mint`). A search for "tUSD" would find some unrelated token of that name.
  tusd: USDC_MINT,
  tsol: SOL_MINT,
  tbtc: WBTC_MINT,
  teth: WETH_MINT,
  tjup: JUP_MINT,
  tbonk: BONK_MINT,
};

export const FLOW_WINDOWS = ["5m", "1h", "6h", "24h"] as const;
export type FlowWindow = (typeof FLOW_WINDOWS)[number];

/** DEX trading in one window. Volumes are USD; null where the source doesn't split buys from sells. */
export interface Flow {
  priceChangePct: number | null;
  buyVolumeUsd: number | null;
  sellVolumeUsd: number | null;
  buys: number | null;
  sells: number | null;
  traders: number | null;
  netBuyers: number | null;
  liquidityChangePct: number | null;
}

export interface TokenInfo {
  token: MarketToken;
  priceUsd: number;
  marketCapUsd: number | null;
  liquidityUsd: number | null;
  holders: number | null;
  verified: boolean;
  audit: { mintAuthorityDisabled: boolean | null; freezeAuthorityDisabled: boolean | null; topHoldersPct: number | null } | null;
  flows: Record<FlowWindow, Flow | null>;
  source: "Jupiter" | "DexScreener";
}

// ── Jupiter Tokens API ──────────────────────────────────────────────────────

const optionalNumber = z.number().nullish();
const jupiterStatsSchema = z
  .object({
    priceChange: optionalNumber,
    liquidityChange: optionalNumber,
    buyVolume: optionalNumber,
    sellVolume: optionalNumber,
    numBuys: optionalNumber,
    numSells: optionalNumber,
    numTraders: optionalNumber,
    numNetBuyers: optionalNumber,
  })
  .nullish();
const jupiterTokenSchema = z.object({
  id: z.string(),
  name: z.string(),
  symbol: z.string(),
  icon: z.string().nullish(),
  usdPrice: optionalNumber,
  mcap: optionalNumber,
  liquidity: optionalNumber,
  holderCount: optionalNumber,
  isVerified: z.boolean().nullish(),
  audit: z
    .object({
      mintAuthorityDisabled: z.boolean().nullish(),
      freezeAuthorityDisabled: z.boolean().nullish(),
      topHoldersPercentage: optionalNumber,
    })
    .nullish(),
  stats5m: jupiterStatsSchema,
  stats1h: jupiterStatsSchema,
  stats6h: jupiterStatsSchema,
  stats24h: jupiterStatsSchema,
});
type JupiterToken = z.infer<typeof jupiterTokenSchema>;

function jupiterFlow(stats: z.infer<typeof jupiterStatsSchema>): Flow | null {
  if (!stats) return null;
  return {
    priceChangePct: stats.priceChange ?? null,
    buyVolumeUsd: stats.buyVolume ?? null,
    sellVolumeUsd: stats.sellVolume ?? null,
    buys: stats.numBuys ?? null,
    sells: stats.numSells ?? null,
    traders: stats.numTraders ?? null,
    netBuyers: stats.numNetBuyers ?? null,
    liquidityChangePct: stats.liquidityChange ?? null,
  };
}

function iconUrl(value: string | null | undefined): string | null {
  return value && URL.canParse(value) ? value : null;
}

function fromJupiter(token: JupiterToken): TokenInfo | null {
  if (token.usdPrice == null) return null;
  return {
    token: { symbol: token.symbol.replace(/^\$/, ""), name: token.name, mint: token.id, icon: iconUrl(token.icon) },
    priceUsd: token.usdPrice,
    marketCapUsd: token.mcap ?? null,
    liquidityUsd: token.liquidity ?? null,
    holders: token.holderCount ?? null,
    verified: token.isVerified === true,
    audit: token.audit
      ? {
          mintAuthorityDisabled: token.audit.mintAuthorityDisabled ?? null,
          freezeAuthorityDisabled: token.audit.freezeAuthorityDisabled ?? null,
          topHoldersPct: token.audit.topHoldersPercentage ?? null,
        }
      : null,
    flows: {
      "5m": jupiterFlow(token.stats5m),
      "1h": jupiterFlow(token.stats1h),
      "6h": jupiterFlow(token.stats6h),
      "24h": jupiterFlow(token.stats24h),
    },
    source: "Jupiter",
  };
}

async function jupiterSearch(query: string): Promise<JupiterToken[]> {
  const apiKey = process.env.JUPITER_API_KEY;
  const base = apiKey ? "https://api.jup.ag" : "https://lite-api.jup.ag";
  return fetchJson(`${base}/tokens/v2/search?query=${encodeURIComponent(query)}`, z.array(jupiterTokenSchema), {
    headers: apiKey ? { "x-api-key": apiKey } : {},
  });
}

/** For a ticker or name: the exact symbol wins (verified first, then deepest liquidity); otherwise Jupiter's top verified hit. */
function pickToken(query: string, candidates: JupiterToken[]): JupiterToken | undefined {
  if (isSolanaAddress(query)) return candidates.find((token) => token.id === query);
  const wanted = query.toLowerCase();
  const rank = (token: JupiterToken): number => (token.isVerified ? 1e15 : 0) + (token.liquidity ?? 0);
  const exact = candidates
    .filter((token) => token.symbol.replace(/^\$/, "").toLowerCase() === wanted || token.name.toLowerCase() === wanted)
    .sort((a, b) => rank(b) - rank(a));
  return exact[0] ?? candidates.find((token) => token.isVerified);
}

// ── DexScreener (fallback when Jupiter rate-limits) ─────────────────────────

const dexWindowSchema = <Value extends z.ZodType>(value: Value) =>
  z.object({ m5: value, h1: value, h6: value, h24: value }).partial().nullish();
const dexPairSchema = z.object({
  baseToken: z.object({ address: z.string(), name: z.string(), symbol: z.string() }),
  priceUsd: z.coerce.number().nullish(),
  priceChange: dexWindowSchema(z.number()),
  txns: dexWindowSchema(z.object({ buys: z.number(), sells: z.number() })),
  liquidity: z.object({ usd: optionalNumber }).nullish(),
  marketCap: optionalNumber,
  info: z.object({ imageUrl: z.string().nullish() }).nullish(),
});

async function dexScreenerInfo(mint: string): Promise<TokenInfo> {
  const pairs = await fetchJson(`https://api.dexscreener.com/tokens/v1/solana/${mint}`, z.array(dexPairSchema));
  const pair = pairs
    .filter((candidate) => candidate.baseToken.address === mint && candidate.priceUsd != null)
    .sort((a, b) => (b.liquidity?.usd ?? 0) - (a.liquidity?.usd ?? 0))[0];
  if (pair?.priceUsd == null) throw new Error(`No market data for ${mint}.`);
  const flow = (window: "m5" | "h1" | "h6" | "h24"): Flow => ({
    priceChangePct: pair.priceChange?.[window] ?? null,
    buyVolumeUsd: null,
    sellVolumeUsd: null,
    buys: pair.txns?.[window]?.buys ?? null,
    sells: pair.txns?.[window]?.sells ?? null,
    traders: null,
    netBuyers: null,
    liquidityChangePct: null,
  });
  return {
    token: { symbol: pair.baseToken.symbol, name: pair.baseToken.name, mint, icon: iconUrl(pair.info?.imageUrl) },
    priceUsd: pair.priceUsd,
    marketCapUsd: pair.marketCap ?? null,
    liquidityUsd: pair.liquidity?.usd ?? null,
    holders: null,
    verified: Object.values(KNOWN_MINTS).includes(mint),
    audit: null,
    flows: { "5m": flow("m5"), "1h": flow("h1"), "6h": flow("h6"), "24h": flow("h24") },
    source: "DexScreener",
  };
}

// ── Token info ──────────────────────────────────────────────────────────────

const tokenInfo = cached(45_000, async (query: string): Promise<TokenInfo> => {
  let candidates: JupiterToken[];
  try {
    candidates = await jupiterSearch(query);
  } catch (error) {
    if (isSolanaAddress(query)) return dexScreenerInfo(query);
    throw error;
  }
  const picked = pickToken(query, candidates);
  const info = picked ? fromJupiter(picked) : null;
  if (!info) throw new Error(`No Solana token found for "${query}". Ask for its mint address.`);
  return info;
});

/** Resolves a ticker ("SOL", "$WIF"), a name ("jupiter") or a mint address to live market data. Cached 45s. */
export function getTokenInfo(query: string): Promise<TokenInfo> {
  const cleaned = query.trim().replace(/^\$/, "");
  if (cleaned === "") return Promise.reject(new Error("Which token? Give a ticker or a mint address."));
  return tokenInfo(KNOWN_MINTS[cleaned.toLowerCase()] ?? (isSolanaAddress(cleaned) ? cleaned : cleaned.toLowerCase()));
}

// ── Price history ───────────────────────────────────────────────────────────

export interface PricePoint {
  /** Unix milliseconds. */
  t: number;
  priceUsd: number;
}

export interface PriceHistory {
  points: PricePoint[];
  source: "Jupiter" | "CoinGecko";
}

const RANGES: Record<PriceRange, { interval: string; candles: number; days: number; ms: number }> = {
  "1h": { interval: "1_MINUTE", candles: 60, days: 1, ms: 3_600_000 },
  "24h": { interval: "15_MINUTE", candles: 96, days: 1, ms: 86_400_000 },
  "7d": { interval: "1_HOUR", candles: 168, days: 7, ms: 7 * 86_400_000 },
  "30d": { interval: "4_HOUR", candles: 180, days: 30, ms: 30 * 86_400_000 },
};

const jupiterChartSchema = z.object({ candles: z.array(z.object({ time: z.number(), close: z.number() })) });
const coinGeckoChartSchema = z.object({ prices: z.array(z.tuple([z.number(), z.number()])) });

async function jupiterHistory(mint: string, range: PriceRange): Promise<PricePoint[]> {
  const { interval, candles } = RANGES[range];
  const url = `https://datapi.jup.ag/v2/charts/${mint}?interval=${interval}&to=${Date.now()}&candles=${candles}&type=price`;
  const chart = await fetchJson(url, jupiterChartSchema);
  return chart.candles.map((candle) => ({ t: candle.time * 1000, priceUsd: candle.close }));
}

async function coinGeckoHistory(mint: string, range: PriceRange): Promise<PricePoint[]> {
  const { days, ms } = RANGES[range];
  const coin = mint === SOL_MINT ? "solana" : `solana/contract/${mint}`;
  const url = `https://api.coingecko.com/api/v3/coins/${coin}/market_chart?vs_currency=usd&days=${days}`;
  const chart = await fetchJson(url, coinGeckoChartSchema);
  const since = Date.now() - ms;
  return chart.prices.filter(([t]) => t >= since).map(([t, priceUsd]) => ({ t, priceUsd }));
}

const history = cached(60_000, async (key: string): Promise<PriceHistory> => {
  const [mint = "", rangeText] = key.split(":");
  const range = z.enum(["1h", "24h", "7d", "30d"]).parse(rangeText);
  const fromJupiterCharts = await jupiterHistory(mint, range).catch(() => []);
  if (fromJupiterCharts.length >= 2) return { points: fromJupiterCharts, source: "Jupiter" };
  const fromCoinGecko = await coinGeckoHistory(mint, range);
  if (fromCoinGecko.length < 2) throw new Error("No price history available for this token and range.");
  return { points: fromCoinGecko, source: "CoinGecko" };
});

/** USD price series for a mint. Cached 60s. */
export function getPriceHistory(mint: string, range: PriceRange): Promise<PriceHistory> {
  return history(`${mint}:${range}`);
}

export interface PriceSummary {
  startUsd: number;
  endUsd: number;
  changePct: number;
  high: PricePoint;
  low: PricePoint;
}

export function summarize(points: readonly PricePoint[]): PriceSummary {
  const first = points[0];
  const last = points.at(-1);
  if (!first || !last) throw new Error("Empty price series.");
  let high = first;
  let low = first;
  for (const point of points) {
    if (point.priceUsd > high.priceUsd) high = point;
    if (point.priceUsd < low.priceUsd) low = point;
  }
  return { startUsd: first.priceUsd, endUsd: last.priceUsd, changePct: (last.priceUsd / first.priceUsd - 1) * 100, high, low };
}
