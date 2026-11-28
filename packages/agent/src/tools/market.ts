/** Market tools: mainnet, read-only. Every number the agent says about a token comes from one of these. */
import { isSolanaAddress } from "@lune/core/types";
import { z } from "zod";
import { FLOW_WINDOWS, getPriceHistory, getTokenInfo, type PricePoint, summarize, type TokenInfo } from "../data/market";
import { round, usd } from "../format";
import { type PriceRange, priceRangeSchema } from "../widgets";
import { defineTool, json } from "./registry";

export const tokenInput = z.string().min(1).describe('Ticker ("SOL", "JUP", "BONK"), name, or mint address of a Solana token.');
const SOURCE = "Solana mainnet";

/** The token as the model typed it, fit for a label before it is looked up: "sol" → "SOL", a mint → "DezX…B263". */
export function tokenLabel(token: string): string {
  const text = token.trim();
  if (isSolanaAddress(text)) return `${text.slice(0, 4)}…${text.slice(-4)}`;
  return text.length <= 6 ? text.toUpperCase() : text;
}

const LAST: Record<PriceRange, string> = { "1h": "the last hour", "24h": "the last 24 hours", "7d": "the last 7 days", "30d": "the last 30 days" };

/** Plain statements about a token's safety, from on-chain data. Facts, not advice. */
export function tokenNotes(info: TokenInfo): string[] {
  const notes = [info.verified ? "On Jupiter's verified token list." : "Not on Jupiter's verified token list."];
  if (info.audit?.mintAuthorityDisabled === true) notes.push("Supply is fixed: nobody can mint more.");
  if (info.audit?.mintAuthorityDisabled === false) notes.push("An authority can still mint more tokens.");
  if (info.audit?.freezeAuthorityDisabled === true) notes.push("Nobody can freeze holders' tokens.");
  if (info.audit?.freezeAuthorityDisabled === false) notes.push("An authority can freeze token accounts.");
  if (info.audit?.topHoldersPct != null) notes.push(`The 10 largest holders own ${info.audit.topHoldersPct.toFixed(1)}% of the supply.`);
  if (info.liquidityUsd !== null) notes.push(`${usd(info.liquidityUsd)} of trading liquidity on Solana exchanges.`);
  if (info.holders !== null) notes.push(`${info.holders.toLocaleString("en-US")} holders.`);
  return notes;
}

const optional = (value: number | null): number | null => (value === null ? null : round(value));

export const getPriceTool = defineTool({
  name: "get_price",
  description: "Current USD price of a Solana token on mainnet, with its 1h/6h/24h change, market cap and liquidity.",
  input: z.object({ token: tokenInput }),
  category: "market",
  kind: "read",
  label: ({ token }) => `Checking ${tokenLabel(token)} price…`,
  async execute({ token }) {
    const info = await getTokenInfo(token);
    const change24h = info.flows["24h"]?.priceChangePct ?? null;
    return {
      content: json({
        token: info.token.symbol,
        name: info.token.name,
        mint: info.token.mint,
        priceUsd: round(info.priceUsd),
        changePct: { "1h": optional(info.flows["1h"]?.priceChangePct ?? null), "6h": optional(info.flows["6h"]?.priceChangePct ?? null), "24h": optional(change24h) },
        marketCapUsd: optional(info.marketCapUsd),
        liquidityUsd: optional(info.liquidityUsd),
        source: `${info.source}, ${SOURCE}`,
        asOf: new Date().toISOString(),
      }),
      summary: `Checked ${info.token.symbol} price`,
    };
  },
});

const HISTORY_POINTS = 24;
const minute = (point: PricePoint): string => new Date(point.t).toISOString().slice(0, 16);

/** Evenly spaced sample that always keeps the first and last point. */
function sample(points: readonly PricePoint[], count: number): PricePoint[] {
  if (points.length <= count) return [...points];
  return Array.from({ length: count }, (_, index) => points[Math.round((index * (points.length - 1)) / (count - 1))]).filter((point) => point !== undefined);
}

export const getPriceHistoryTool = defineTool({
  name: "get_price_history",
  description:
    "USD price history of a Solana token over the last hour, day, week or month: start, end, change, high, low, the sharpest move and a sampled series. " +
    "Use it to say WHEN and HOW MUCH a price moved.",
  input: z.object({ token: tokenInput, range: priceRangeSchema.describe("How far back: 1h, 24h, 7d or 30d.") }),
  category: "market",
  kind: "read",
  label: ({ token, range }) => `Checking ${tokenLabel(token)} price in ${LAST[range]}…`,
  async execute({ token, range }) {
    const info = await getTokenInfo(token);
    const history = await getPriceHistory(info.token.mint, range);
    const summary = summarize(history.points);
    const series = sample(history.points, HISTORY_POINTS);
    let sharpest = { from: series[0], to: series[1], changePct: 0 };
    for (let index = 1; index < series.length; index++) {
      const from = series[index - 1];
      const to = series[index];
      if (!from || !to) continue;
      const changePct = (to.priceUsd / from.priceUsd - 1) * 100;
      if (Math.abs(changePct) >= Math.abs(sharpest.changePct)) sharpest = { from, to, changePct };
    }
    return {
      content: json({
        token: info.token.symbol,
        range,
        timezone: "UTC",
        startUsd: round(summary.startUsd),
        nowUsd: round(summary.endUsd),
        changePct: round(summary.changePct, 3),
        high: { priceUsd: round(summary.high.priceUsd), at: minute(summary.high) },
        low: { priceUsd: round(summary.low.priceUsd), at: minute(summary.low) },
        sharpestMove:
          sharpest.from && sharpest.to ? { from: minute(sharpest.from), to: minute(sharpest.to), changePct: round(sharpest.changePct, 3) } : null,
        series: series.map((point) => [minute(point), round(point.priceUsd)]),
        source: `${history.source}, ${SOURCE}`,
      }),
      summary: `Checked ${info.token.symbol} price in ${LAST[range]}`,
    };
  },
});

export const getOnchainFlowsTool = defineTool({
  name: "get_onchain_flows",
  description:
    "On-chain trading flows of a Solana token on mainnet exchanges (DEXs) over the last 5m, 1h, 6h and 24h: buy vs sell volume in USD, " +
    "net flow, number of buys, sells and traders, and liquidity change. Shows whether buyers or sellers drove a price move.",
  input: z.object({ token: tokenInput }),
  category: "market",
  kind: "read",
  label: ({ token }) => `Checking ${tokenLabel(token)} buying and selling…`,
  async execute({ token }) {
    const info = await getTokenInfo(token);
    const windows = FLOW_WINDOWS.flatMap((window) => {
      const flow = info.flows[window];
      if (!flow) return [];
      const net = flow.buyVolumeUsd !== null && flow.sellVolumeUsd !== null ? flow.buyVolumeUsd - flow.sellVolumeUsd : null;
      return [
        {
          window,
          priceChangePct: optional(flow.priceChangePct),
          buyVolumeUsd: optional(flow.buyVolumeUsd),
          sellVolumeUsd: optional(flow.sellVolumeUsd),
          netFlowUsd: optional(net),
          buys: flow.buys,
          sells: flow.sells,
          traders: flow.traders,
          netBuyers: flow.netBuyers,
          liquidityChangePct: optional(flow.liquidityChangePct),
        },
      ];
    });
    return {
      content: json({
        token: info.token.symbol,
        note: "netFlowUsd = buy volume − sell volume on Solana DEXs; negative means sellers dominated.",
        windows,
        liquidityUsd: optional(info.liquidityUsd),
        holders: info.holders,
        source: `${info.source} DEX data, ${SOURCE}`,
      }),
      summary: `Checked ${info.token.symbol} buying and selling`,
    };
  },
});

export const checkTokenTool = defineTool({
  name: "check_token",
  description:
    "Safety facts about a Solana token from on-chain data: verified or not, whether more can be minted, whether accounts can be frozen, " +
    "how concentrated the holders are, liquidity. Use before the user buys an unfamiliar token.",
  input: z.object({ token: tokenInput }),
  category: "market",
  kind: "read",
  label: ({ token }) => `Checking ${tokenLabel(token)} authorities, holders and liquidity…`,
  async execute({ token }) {
    const info = await getTokenInfo(token);
    const facts = tokenNotes(info);
    return {
      content: json({
        token: info.token.symbol,
        name: info.token.name,
        mint: info.token.mint,
        priceUsd: round(info.priceUsd),
        marketCapUsd: optional(info.marketCapUsd),
        facts,
        source: `${info.source}, ${SOURCE}`,
      }),
      summary: `Checked ${info.token.symbol} authorities, holders and liquidity`,
      detail: facts.join(" "),
    };
  },
});
