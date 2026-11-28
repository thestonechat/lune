/**
 * MOCK LAYER — Send and Swap (POST /api/send, /api/swap/tokens, /api/swap/quote, /api/swap) with the server's shapes.
 * Both create an approval the owner signs; `settleApproval` (actions.ts) moves the balances once it is signed.
 */
import { formatUnits, type HistoryRange, type TokenHistory } from "@lune/core/contracts";
import type { SwapQuote, SwapToken } from "@lune/ui/wallet";
import type { ApiClient } from "../client";
import { ApiError } from "../errors";
import type { Approval, Token, Warning } from "../types";
import { createOwnerApproval, walletOverview } from "./actions";
import { SOL_PRICE, TOKENS, ahead } from "./data";
import { commit, delay, getDb } from "./store";

const FEE_BPS = 10;
const QUOTE_TTL_MS = 20_000;
const LOGOS: Record<string, string> = {
  SOL: "https://raw.githubusercontent.com/solana-labs/token-list/main/assets/mainnet/So11111111111111111111111111111111111111112/logo.png",
};

const priceOf = (token: Token) => (token.symbol === "SOL" ? SOL_PRICE : 1);
const tokenByMint = (mint: string) => Object.values(TOKENS).find((t) => t.mint === mint);
const amountOf = (amount: string, token: Token) => Number(formatUnits(amount, token.decimals));
const units = (value: number, token: Token) => BigInt(Math.floor(value * 10 ** token.decimals)).toString();

type Quoted = { sell: string; buy: string; sold: string; bought: string; fee: string };

/** Listed but not held and without a pool: picking it shows the "no route" state. */
const UNROUTED: SwapToken = {
  token: { mint: "DezXAZ8z7PnrnRJjz3wXBoRgixCa6xjnB7YaB1pPB263" as Token["mint"], symbol: "BONK", name: "Bonk", decimals: 5, iconUrl: "https://arweave.net/hQiPZOsRZXGXBJd_82PhVdlM_hACsT_q6wqwf5cSY7I" },
  amount: "0",
  priceUsd: 0.0000231,
  valueUsd: 0,
  change24hPct: null,
};

function withSimulation(approval: Approval, simulation: Approval["simulation"]) {
  commit(() => void (approval.simulation = simulation));
  return structuredClone(approval);
}

const RANGE_MS: Record<HistoryRange, number> = { "1h": 3_600_000, "1d": 86_400_000, "1w": 7 * 86_400_000, "1m": 30 * 86_400_000 };

/** A calm, repeatable walk that ends on the mock price (the dollar token stays flat). */
function mockHistory(token: Token, range: HistoryRange): TokenHistory {
  const now = Date.now();
  const end = priceOf(token);
  const wobble = token.symbol === "SOL" ? 0.04 : 0;
  const seed = range.charCodeAt(1);
  const points = Array.from({ length: 96 }, (_, i) => {
    const k = 1 - i / 95;
    const price = end * (1 + wobble * k * (Math.sin(i / 7 + seed) * 0.6 + Math.sin(i / 2.3 + seed * 3) * 0.25 - 0.3));
    return { t: now - k * RANGE_MS[range], price };
  });
  const prices = points.map((p) => p.price);
  const first = prices[0] ?? end;
  return { range, points, change: (end / first - 1) * 100, high: Math.max(...prices), low: Math.min(...prices), priceUsd: end, change24hPct: token.symbol === "SOL" ? 2.4 : 0 };
}

export const walletFlowsMock: Pick<ApiClient, "createSend" | "listSwapTokens" | "quoteSwap" | "createSwap" | "getTokenHistory"> = {
  async getTokenHistory(mint, range) {
    await delay(300);
    const token = tokenByMint(mint);
    if (!token) throw new ApiError("not_found", "This token has no market price.");
    return mockHistory(token, range);
  },

  async createSend({ to, amount, mint, memo }) {
    await delay(500);
    const token = tokenByMint(mint);
    if (!token) throw new ApiError("invalid_request", "Lune doesn't know this token.");
    const contacts = getDb().contacts;
    const contact = "contactId" in to ? contacts.find((c) => c.id === to.contactId) : contacts.find((c) => c.addresses.some((a) => a.address === to.address));
    const address = "address" in to ? to.address : contact?.addresses.find((a) => a.allowlist === "active")?.address;
    if (!address) throw new ApiError("invalid_request", "This contact has no confirmed address yet.");
    const held = getDb().balances[token.symbol as keyof typeof TOKENS];
    if (amountOf(amount, token) > held) throw new ApiError("invalid_request", `You only have ${held} ${token.symbol}.`);
    const sent = getDb().activity.some((a) => a.type === "payment" && a.counterparty.address === address);
    const warnings: Warning[] = [];
    if (!contact && !sent) warnings.push({ code: "first_time_recipient", severity: "warning", message: "You've never sent to this address." });
    if (amountOf(amount, token) === held) warnings.push({ code: "drains_balance", severity: "warning", message: `Your ${token.symbol} balance would go to 0.` });
    const approval = createOwnerApproval({ kind: "payment", to: { address, name: contact?.name ?? null, contactId: contact?.id ?? null }, amount: { token, amount }, memo: memo ?? null }, "You're sending from your wallet.");
    return withSimulation(approval, { ok: true, changes: [{ token, delta: `-${amount}` }], warnings, error: null, fees: { network: "sponsored", lune: null } });
  },

  async listSwapTokens() {
    await delay(250);
    return [
      ...walletOverview().portfolio.holdings.map((h): SwapToken => ({ ...h, token: LOGOS[h.token.symbol] ? { ...h.token, iconUrl: LOGOS[h.token.symbol] } : h.token })),
      UNROUTED,
    ];
  },

  /** The fee is taken from what is sold; the rest converts at the mock price and arrives exactly (minReceived = buy). */
  async quoteSwap({ inputMint, outputMint, amount }) {
    await delay(600);
    const sell = tokenByMint(inputMint);
    const buy = tokenByMint(outputMint);
    if (!sell || !buy || sell.mint === buy.mint) throw new ApiError("not_found", "No route for this pair");
    const sold = amountOf(amount, sell);
    const fee = (sold * FEE_BPS) / 10_000;
    const out = ((sold - fee) * priceOf(sell)) / priceOf(buy);
    const held = getDb().balances[sell.symbol as keyof typeof TOKENS];
    const enough = sold <= held;
    const quoted: Quoted = { sell: sell.mint, buy: buy.mint, sold: amount, bought: units(out, buy), fee: units(fee, sell) };
    return {
      quoteId: btoa(JSON.stringify(quoted)),
      sell: { token: sell, amount },
      buy: { token: buy, amount: quoted.bought },
      minReceived: { token: buy, amount: quoted.bought },
      fee: { token: sell, amount: quoted.fee },
      feeBps: FEE_BPS,
      priceImpactPct: 0.04,
      route: "Jupiter via Orca",
      expiresAt: ahead(QUOTE_TTL_MS),
      simulation: {
        ok: enough,
        changes: [
          { token: sell, delta: `-${amount}` },
          { token: buy, delta: quoted.bought },
        ],
        warnings: enough ? [] : [{ code: "would_fail", severity: "danger", message: `You only hold ${held} ${sell.symbol}.` }],
        error: enough ? null : "insufficient funds",
        fees: { network: "sponsored", lune: { token: sell, amount: quoted.fee } },
      },
    } satisfies SwapQuote;
  },

  async createSwap({ quoteId }) {
    await delay(500);
    let quoted: Quoted;
    try {
      quoted = JSON.parse(atob(quoteId)) as Quoted;
    } catch {
      throw new ApiError("invalid_request", "Not a quote");
    }
    const sell = tokenByMint(quoted.sell);
    const buy = tokenByMint(quoted.buy);
    if (!sell || !buy) throw new ApiError("expired", "This quote expired");
    const approval = createOwnerApproval(
      { kind: "swap", sell: { token: sell, amount: quoted.sold }, buy: { token: buy, amount: quoted.bought }, fee: { token: sell, amount: quoted.fee }, priceImpactPct: 0.04, route: "Jupiter via Orca" },
      "You're swapping in your wallet.",
    );
    return withSimulation(approval, { ok: true, changes: [{ token: sell, delta: `-${quoted.sold}` }, { token: buy, delta: quoted.bought }], warnings: [], error: null });
  },
};
