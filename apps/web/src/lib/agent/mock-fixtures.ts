/**
 * MOCK LAYER — widget fixtures shared by the mock scripts and the demo conversation, in `@lune/agent/client` shapes.
 */
import type { WidgetOf } from "@lune/agent/client";
import { TOKENS, solSeries } from "@/lib/api/mock/data";
import type { ActivityItem, Approval } from "@/lib/api/types";

export function solChart(): WidgetOf<"price_chart"> {
  const series = solSeries();
  const first = series[0].priceUsd;
  const last = series.at(-1)!.priceUsd;
  const prices = series.map((p) => p.priceUsd);
  return {
    type: "price_chart",
    token: { symbol: "SOL", name: "Solana", mint: TOKENS.SOL.mint, icon: "https://raw.githubusercontent.com/solana-labs/token-list/main/assets/mainnet/So11111111111111111111111111111111111111112/logo.png" },
    range: "24h",
    priceUsd: last,
    changePct: ((last - first) / first) * 100,
    highUsd: Math.max(...prices),
    lowUsd: Math.min(...prices),
    series,
  };
}

export const solSources = (): WidgetOf<"sources"> => ({
  type: "sources",
  items: [
    { title: "SOL slides as 1.2M tokens move to exchanges overnight", url: "https://www.coindesk.com/markets", publisher: "CoinDesk", sourceIconUrl: "https://www.google.com/s2/favicons?domain=coindesk.com&sz=64", publishedAt: new Date(Date.now() - 3.5 * 3_600_000).toISOString() },
    { title: "Large Binance hot-wallet inflows (Solana)", url: "https://solscan.io/", publisher: "Solscan", publishedAt: new Date(Date.now() - 5 * 3_600_000).toISOString() },
    { title: "Crypto markets soften ahead of US data", url: "https://www.theblock.co/latest", publisher: "The Block", publishedAt: new Date(Date.now() - 6 * 3_600_000).toISOString() },
  ],
});

export const solNews = (): WidgetOf<"news"> => ({
  type: "news",
  topic: "Solana",
  items: [
    { title: "Exchange inflows spike as SOL tests $185", url: "https://www.coindesk.com/markets", publisher: "CoinDesk", imageUrl: "https://picsum.photos/seed/lune-sol/240", sourceIconUrl: "https://www.google.com/s2/favicons?domain=coindesk.com&sz=64", publishedAt: new Date(Date.now() - 2 * 3_600_000).toISOString(), summary: "About 1.2M SOL hit exchange wallets between 2 and 5 am UTC." },
    { title: "Firedancer client hits new mainnet milestone", url: "https://www.theblock.co/latest", publisher: "The Block", publishedAt: new Date(Date.now() - 9 * 3_600_000).toISOString(), summary: "Validator diversity keeps improving; no impact on today's price." },
  ],
});

export const bonkToken = (): WidgetOf<"token"> => ({
  type: "token",
  token: { symbol: "BONK", name: "Bonk", mint: "DezXAZ8z7PnrnRJjz3wXBoRgixCa6xjnB7YaB1pPB263", icon: null },
  priceUsd: 0.0000231,
  change24hPct: -4.2,
  marketCapUsd: 1_740_000_000,
  volume24hUsd: 212_000_000,
  liquidityUsd: 38_400_000,
  holders: 912_000,
  verified: true,
  notes: ["Mint authority renounced — no one can create more.", "Freeze authority off — your tokens can't be frozen.", "Top 10 holders own 38%, mostly exchanges.", "Deep liquidity on Jupiter routes."],
});

/** The quote card for a swap approval (the real wallet tool emits it with the quote). */
export function swapQuote(approval: Approval): WidgetOf<"swap_quote"> {
  if (approval.payload.kind !== "swap") throw new Error("Not a swap approval");
  const { sell, buy, priceImpactPct, route } = approval.payload;
  // Lune's 0.1% swap fee, in the token sold.
  const fee = approval.payload.fee ?? { token: sell.token, amount: (BigInt(sell.amount) / 1000n).toString() };
  return { type: "swap_quote", quoteId: approval.id, sell, buy, priceImpactPct, route, fee, feeBps: 10, simulation: structuredClone(approval.simulation!), expiresAt: approval.expiresAt };
}

/** The confirmed / blocked tx card for an activity item the AI key signed. */
export function txResult(item: ActivityItem): WidgetOf<"tx_result"> {
  const blocked = item.type === "blocked";
  return {
    type: "tx_result",
    status: item.status === "failed" ? "failed" : "confirmed",
    signature: item.signature!,
    explorerUrl: item.explorerUrl!,
    amount: item.type === "payment" || item.type === "blocked" ? item.amount : null,
    counterparty: item.type === "payment" || item.type === "blocked" ? item.counterparty : null,
    blockedByChain: blocked && item.blockedBy === "chain",
    error: blocked ? item.errorMessage : null,
  };
}
