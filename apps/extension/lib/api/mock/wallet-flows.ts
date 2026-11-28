/**
 * MOCK Send and Swap (POST /api/send, /api/swap/tokens, /api/swap/quote, /api/swap) with the server's shapes. Both create
 * an approval the owner signs; `executeApproval` moves the balances once it is signed.
 */
import type { HistoryRange, Token, TokenHistory, Warning } from '@lune/core/contracts';
import type { SwapQuote, SwapToken } from '@lune/ui/wallet';
import type { LuneApi } from '../client';
import { ApiRequestError } from '../http';
import { buildApproval } from './approvals';
import { fromNow, SOL, SOL_PRICE_USD, TUSD } from './data';
import { latency, readState, update } from './store';

const FEE_BPS = 10n;
const QUOTE_TTL_MS = 20_000;
const SOL_LOGO = 'https://raw.githubusercontent.com/solana-labs/token-list/main/assets/mainnet/So11111111111111111111111111111111111111112/logo.png';
const TOKENS = [TUSD, SOL];
/** Listed but not held and without a pool: picking it shows the "no route" state. */
const UNROUTED: SwapToken = {
  token: { mint: 'DezXAZ8z7PnrnRJjz3wXBoRgixCa6xjnB7YaB1pPB263' as Token['mint'], symbol: 'BONK', name: 'Bonk', decimals: 5, iconUrl: 'https://arweave.net/hQiPZOsRZXGXBJd_82PhVdlM_hACsT_q6wqwf5cSY7I' },
  amount: '0',
  priceUsd: 0.0000231,
  valueUsd: 0,
  change24hPct: null,
};

type Symbol = 'tUSD' | 'SOL';
type Quoted = { sell: string; buy: string; sold: string; bought: string; fee: string };

/** A pair the mock can't price fails like the server's: 404 not_found. */
const routed = (mint: string): Token => TOKENS.find((t) => t.mint === mint) ?? noRoute();
const noRoute = (): never => {
  throw new ApiRequestError(404, 'not_found', 'No route for this pair');
};
const tokenOf = (mint: string): Token => TOKENS.find((t) => t.mint === mint) ?? fail('No route for this pair');
const priceOf = (token: Token) => (token === SOL ? SOL_PRICE_USD : 1);
const balanceOf = async (token: Token) => BigInt((await readState()).balances[token.symbol as Symbol]);

function fail(message: string): never {
  throw new Error(message);
}

/** `amount` of `sell` in `buy` base units at the mock prices. */
function convert(amount: bigint, sell: Token, buy: Token): bigint {
  const usdMicros = (amount * BigInt(Math.round(priceOf(sell) * 1e6))) / 10n ** BigInt(sell.decimals);
  return (usdMicros * 10n ** BigInt(buy.decimals)) / BigInt(Math.round(priceOf(buy) * 1e6));
}

const RANGE_MS: Record<HistoryRange, number> = { '1h': 3_600_000, '1d': 86_400_000, '1w': 7 * 86_400_000, '1m': 30 * 86_400_000 };

/** A calm, repeatable walk that ends on the mock price (the dollar token stays flat). */
function mockHistory(token: Token, range: HistoryRange): TokenHistory {
  const now = Date.now();
  const sol = token.mint === SOL.mint;
  const end = sol ? SOL_PRICE_USD : 1;
  const seed = range.charCodeAt(1);
  const points = Array.from({ length: 96 }, (_, i) => {
    const k = 1 - i / 95;
    const wave = Math.sin(i / 7 + seed) * 0.6 + Math.sin(i / 2.3 + seed * 3) * 0.25 - 0.3;
    return { t: now - k * RANGE_MS[range], price: end * (1 + (sol ? 0.04 : 0) * k * wave) };
  });
  const prices = points.map((p) => p.price);
  return { range, points, change: (end / (prices[0] ?? end) - 1) * 100, high: Math.max(...prices), low: Math.min(...prices), priceUsd: end, change24hPct: sol ? 2.4 : 0 };
}

export const walletFlowsMock: Pick<LuneApi, 'createSend' | 'listSwapTokens' | 'quoteSwap' | 'createSwap' | 'getTokenHistory'> = {
  async getTokenHistory(mint, range) {
    await latency();
    return mockHistory(routed(mint), range);
  },

  async createSend({ to, amount, mint, memo }) {
    await latency(450);
    const token = tokenOf(mint);
    const held = await balanceOf(token);
    if (BigInt(amount) > held) fail(`You don't have that much ${token.symbol}.`);
    return update((state) => {
      const contact = 'contactId' in to ? state.contacts.find((c) => c.id === to.contactId) : state.contacts.find((c) => c.addresses.some((a) => a.address === to.address));
      const address = 'address' in to ? to.address : (contact?.addresses.find((a) => a.allowlist === 'active')?.address ?? fail('This contact has no confirmed address yet.'));
      const known = !!contact || state.activity.some((a) => a.type === 'payment' && a.counterparty.address === address);
      const warnings: Warning[] = [];
      if (!known) warnings.push({ code: 'first_time_recipient', severity: 'warning', message: "You've never sent to this address." });
      if (BigInt(amount) === held) warnings.push({ code: 'drains_balance', severity: 'warning', message: `Your ${token.symbol} balance would go to 0.` });
      const approval = buildApproval({
        payload: { kind: 'payment', to: { address, name: contact?.name ?? null, contactId: contact?.id ?? null }, amount: { token, amount }, memo: memo ?? null },
        reason: "You're sending from your wallet.",
        requestedVia: 'extension',
        simulation: { ok: true, changes: [{ token, delta: `-${amount}` }], warnings, error: null, fees: { network: 'sponsored', lune: null } },
      });
      state.approvals.unshift(approval);
      return approval;
    });
  },

  async listSwapTokens() {
    await latency();
    const { balances } = await readState();
    const held = TOKENS.map((token): SwapToken => {
      const amount = balances[token.symbol as Symbol];
      const valueUsd = (Number(amount) / 10 ** token.decimals) * priceOf(token);
      return { token: token === SOL ? { ...token, iconUrl: SOL_LOGO } : token, amount, priceUsd: priceOf(token), valueUsd, change24hPct: null };
    });
    return [...held, UNROUTED];
  },

  /** The fee is taken from what is sold; the rest converts at the mock price and arrives exactly (minReceived = buy). */
  async quoteSwap({ inputMint, outputMint, amount }) {
    await latency(600);
    const sell = routed(inputMint);
    const buy = routed(outputMint);
    if (sell === buy) noRoute();
    const fee = (BigInt(amount) * FEE_BPS) / 10_000n;
    const out = convert(BigInt(amount) - fee, sell, buy);
    const enough = BigInt(amount) <= (await balanceOf(sell));
    const quoted: Quoted = { sell: sell.mint, buy: buy.mint, sold: amount, bought: out.toString(), fee: fee.toString() };
    return {
      quoteId: btoa(JSON.stringify(quoted)),
      sell: { token: sell, amount },
      buy: { token: buy, amount: quoted.bought },
      minReceived: { token: buy, amount: quoted.bought },
      fee: { token: sell, amount: quoted.fee },
      feeBps: Number(FEE_BPS),
      priceImpactPct: 0.04,
      route: 'Jupiter via Orca',
      expiresAt: fromNow(QUOTE_TTL_MS),
      simulation: {
        ok: enough,
        changes: [
          { token: sell, delta: `-${amount}` },
          { token: buy, delta: quoted.bought },
        ],
        warnings: enough ? [] : [{ code: 'would_fail', severity: 'danger', message: `You don't hold enough ${sell.symbol}.` }],
        error: enough ? null : 'insufficient funds',
        fees: { network: 'sponsored', lune: { token: sell, amount: quoted.fee } },
      },
    } satisfies SwapQuote;
  },

  async createSwap({ quoteId }) {
    await latency(450);
    const quoted = JSON.parse(atob(quoteId)) as Quoted;
    const sell = tokenOf(quoted.sell);
    const buy = tokenOf(quoted.buy);
    return update((state) => {
      const approval = buildApproval({
        payload: { kind: 'swap', sell: { token: sell, amount: quoted.sold }, buy: { token: buy, amount: quoted.bought }, fee: { token: sell, amount: quoted.fee }, priceImpactPct: 0.04, route: 'Jupiter via Orca' },
        reason: "You're swapping in your wallet.",
        requestedVia: 'extension',
        simulation: { ok: true, changes: [{ token: sell, delta: `-${quoted.sold}` }, { token: buy, delta: quoted.bought }], warnings: [], error: null },
      });
      state.approvals.unshift(approval);
      return approval;
    });
  },
};
