/** MOCK — demo widget data for the scripted agent: SOL market, news, token checks, portfolio and DCA rules. */
import type { MarketToken, WidgetOf } from '@lune/agent/client';
import type { Portfolio, Rule } from '@lune/core/contracts';
import { ago, DAY, fromNow, HOUR, money, SOL, SOL_CHANGE_24H_PCT, SOL_PRICE_USD, TUSD, type MockState } from './data';

const SOL_MARKET: MarketToken = { symbol: 'SOL', name: 'Solana', mint: SOL.mint, icon: null };

/** 24h of 15-minute SOL prices: drifting, then the overnight drop, then a partial recovery. Deterministic. */
export function solChart(): WidgetOf<'price_chart'> {
  const start = SOL_PRICE_USD / (1 + SOL_CHANGE_24H_PCT / 100);
  const now = Date.now();
  const series = Array.from({ length: 97 }, (_, i) => {
    const x = i / 96;
    const drop = x < 0.45 ? 0 : x < 0.62 ? ((x - 0.45) / 0.17) * 0.082 : 0.082 - (x - 0.62) * 0.055;
    const wiggle = Math.sin(i * 1.7) * 0.004 + Math.sin(i * 0.43) * 0.006;
    return { t: now - DAY + i * 15 * 60_000, priceUsd: +(start * (1 - drop + wiggle)).toFixed(2) };
  });
  const prices = series.map((point) => point.priceUsd);
  return {
    type: 'price_chart', token: SOL_MARKET, range: '24h', priceUsd: SOL_PRICE_USD, changePct: SOL_CHANGE_24H_PCT,
    highUsd: Math.max(...prices), lowUsd: Math.min(...prices), series,
  };
}

/** Numbered in this order — the answer text cites them as [1] [2] [3]. */
export function solSources(): WidgetOf<'sources'> {
  return {
    type: 'sources',
    items: [
      { title: '$410M of SOL moved off Binance overnight', url: 'https://www.theblock.co/', publisher: 'The Block', publishedAt: ago(5 * HOUR) },
      { title: 'Large holders shift SOL into staking ahead of upgrade', url: 'https://www.coindesk.com/', publisher: 'CoinDesk', publishedAt: ago(8 * HOUR) },
      { title: 'Exchange net flows — Solana', url: 'https://solscan.io/', publisher: 'Helius on-chain data', publishedAt: null },
    ],
  };
}

export function solNews(): WidgetOf<'news'> {
  return {
    type: 'news',
    topic: 'Solana',
    items: [
      {
        title: '$410M of SOL moved off Binance overnight',
        url: 'https://www.theblock.co/',
        publisher: 'The Block',
        publishedAt: ago(5 * HOUR),
        summary: 'One of the largest single-day exchange outflows this year; most of it went to fresh wallets.',
      },
      {
        title: 'Large holders shift SOL into staking ahead of upgrade',
        url: 'https://www.coindesk.com/',
        publisher: 'CoinDesk',
        publishedAt: ago(8 * HOUR),
        summary: 'Staked SOL rose 1.4% in a day as validators prepare for next week’s network upgrade.',
      },
      {
        title: 'Weekend liquidity thins across Solana DEXs',
        url: 'https://www.blockworks.co/',
        publisher: 'Blockworks',
        publishedAt: ago(14 * HOUR),
        summary: 'Lower volume made prices more sensitive to a few large sellers.',
      },
    ],
  };
}

type TokenCheck = { widget: WidgetOf<'token'>; verdict: string };

const KNOWN_TOKENS: Record<string, TokenCheck> = {
  SOL: {
    widget: {
      type: 'token', token: SOL_MARKET, priceUsd: SOL_PRICE_USD, change24hPct: SOL_CHANGE_24H_PCT,
      marketCapUsd: 91_800_000_000, volume24hUsd: 4_120_000_000, liquidityUsd: 612_000_000, holders: null, verified: true,
      notes: ['Solana’s own token — nobody can mint more or freeze it', 'Trades on every major exchange'],
    },
    verdict: `SOL is Solana's own token — nobody can mint more or freeze it, and it trades everywhere. It's down ${Math.abs(SOL_CHANGE_24H_PCT)}% today with the rest of the market.`,
  },
  JUP: {
    widget: {
      type: 'token', token: { symbol: 'JUP', name: 'Jupiter', mint: 'JUPyiwrYJFskUPiHa7hkeR8VUtAeFoSYbKedZNsDvCN', icon: null }, priceUsd: 0.84, change24hPct: -3.2,
      marketCapUsd: 1_130_000_000, volume24hUsd: 86_000_000, liquidityUsd: 24_000_000, holders: 812_000, verified: true,
      notes: ['A large share of the supply is still scheduled to unlock', 'Liquid on Jupiter and major exchanges'],
    },
    verdict: `JUP is an established token, but a big part of its supply is still unlocking, which can push the price down over time.`,
  },
};

/** Ticker from "$BONK" / a known symbol in the text; SOL when nothing matches. */
export function findTicker(text: string): string {
  const dollar = /\$([a-z]{2,10})\b/i.exec(text)?.[1];
  if (dollar) return dollar.toUpperCase();
  return Object.keys(KNOWN_TOKENS).find((symbol) => new RegExp(`\\b${symbol}\\b`, 'i').test(text)) ?? 'SOL';
}

/** Token card + what Lune says about it. Unknown tickers get the classic fresh-memecoin profile. */
export function tokenCheck(symbol: string): TokenCheck {
  const known = KNOWN_TOKENS[symbol];
  if (known) return known;
  return {
    widget: {
      type: 'token', token: { symbol, name: symbol, mint: '9xQeWvG816bUx9EPjHmaT23yvVM2ZWbrrpZb9PusVFin', icon: null }, priceUsd: 0.000412, change24hPct: 38.4,
      marketCapUsd: 412_000, volume24hUsd: 96_000, liquidityUsd: 38_000, holders: 1_240, verified: false,
      notes: ['Created 3 days ago', 'The top 10 wallets hold 81% of the supply', 'Its creator can still mint more', 'Only $38k of liquidity — it may be hard to sell'],
    },
    verdict: `Be careful with ${symbol}. It's 3 days old, a handful of wallets hold most of it, and its creator can still mint more — that's how most rug pulls look.`,
  };
}

export function portfolioOf(state: MockState): Portfolio {
  const tusd = Number(state.balances.tUSD) / 10 ** TUSD.decimals;
  const solUsd = (Number(state.balances.SOL) / 10 ** SOL.decimals) * SOL_PRICE_USD;
  const change = solUsd - solUsd / (1 + SOL_CHANGE_24H_PCT / 100);
  return {
    totalUsd: tusd + solUsd,
    change24hUsd: change,
    change24hPct: (change / (tusd + solUsd - change)) * 100,
    updatedAt: new Date().toISOString(),
    holdings: [
      { token: SOL, amount: state.balances.SOL, priceUsd: SOL_PRICE_USD, valueUsd: solUsd, change24hPct: SOL_CHANGE_24H_PCT },
      { token: TUSD, amount: state.balances.tUSD, priceUsd: 1, valueUsd: tusd, change24hPct: 0 },
    ],
  };
}

/** Next 9:00 local time. */
function nextMorning(): string {
  const next = new Date();
  next.setHours(9, 0, 0, 0);
  if (next.getTime() <= Date.now()) next.setDate(next.getDate() + 1);
  return next.toISOString();
}

export function dcaRule(spendUsd: number): Rule {
  return {
    id: crypto.randomUUID(),
    name: `Buy $${spendUsd} of SOL every morning`,
    status: 'pending_approval',
    params: { kind: 'dca', spend: money(spendUsd, TUSD), buy: SOL, everySeconds: 86_400 },
    nextRunAt: nextMorning(),
    lastRunAt: null,
    runCount: 0,
    createdAt: fromNow(0),
  };
}
