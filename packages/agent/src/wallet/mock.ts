/**
 * MOCK wallet — demo data, no chain, no database. Nothing here moves money.
 * It exists so the agent's wallet tools and their widgets can be built and tested without a funded wallet.
 * Balances and contacts are fixed; "transactions" get a random, non-existent signature. Its tokens and swaps look
 * like the real wallet's on devnet: a test dollar and tSOL at the live mainnet SOL price, quotes with Lune's fee.
 * Its `pay` follows the real policy (see `pay` below) so the agent's behaviour around approvals and refusals can be
 * tested.
 */
import {
  type Allowance,
  type Approval,
  type ApprovalPayload,
  type Counterparty,
  formatUnits,
  type Money,
  parseUnits,
  type Rule,
  type Simulation,
  type SwapQuote,
  type Token,
  type Warning,
} from "@lune/core/contracts";
import { asSolanaAddress, asSolanaSignature } from "@lune/core/types";
import { z } from "zod";
import { getTokenInfo } from "../data/market";
import type { ActionOutcome, TxResult, WalletContact, WalletProvider } from "./provider";

const TUSD: Token = { mint: asSolanaAddress("2VCr972NnAEqVufkwgsN2vRun5pQSLyzAbuh8y7nt8qo"), symbol: "tUSD", name: "Lune test dollar", decimals: 6 };
const TSOL: Token = { mint: asSolanaAddress("6wi88YTvnmDLZCg9xdk5DSsrPKQ4cVPyG7mFxbizSNkZ"), symbol: "tSOL", name: "Lune test SOL", decimals: 9 };
const TOKENS = [TUSD, TSOL];

/** A token by its symbol, or by the symbol of the mainnet token it stands for ("SOL" finds tSOL), like the real wallet. */
function tokenNamed(symbol: string): Token | null {
  const said = symbol.trim().toLowerCase();
  return TOKENS.find((token) => token.symbol.toLowerCase() === said) ?? (said === "sol" ? TSOL : null);
}

/** Lune's swap fee, as the real wallet charges it: 0.1% of what is sold, taken in that token. */
const FEE_BPS = 10;
const feeOf = (sold: bigint): bigint => (sold * BigInt(FEE_BPS)) / 10_000n;
const ROUTE = "Jupiter · mainnet price, devnet tokens";

const BALANCE = 142_500_000n; // 142.5 tUSD
const SOL_HELD = 750_000_000n; // 0.75 tSOL
const DAILY_LIMIT = 50_000_000n;
const SPENT_TODAY = 12_000_000n;
const REMAINING_TODAY = DAILY_LIMIT - SPENT_TODAY;

const CONTACTS: WalletContact[] = [
  { id: "00000000-0000-4000-8000-000000000001", name: "Nika Beridze", aliases: ["nika", "my designer"], kind: "person", addresses: [asSolanaAddress("DXUaohQukHmQCMZ2rxNt2FhGGAuPqBRBuvJJHpu1Fpis")] },
  { id: "00000000-0000-4000-8000-000000000002", name: "Mariam", aliases: ["mom"], kind: "person", addresses: [asSolanaAddress("9WzDXwBbmkg8ZTbNMqUxvQRAyrZzDsGYdLVL9zYtAWWM")] },
  { id: "00000000-0000-4000-8000-000000000003", name: "Supra House", aliases: ["supra"], kind: "merchant", addresses: [asSolanaAddress("4AMmDaFQ1gmChuPuy1SjuSuBs3TWL7rcHaHW4yHJMf9Z")] },
];

const BASE58 = "123456789ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz";
function mockSignature() {
  const bytes = crypto.getRandomValues(new Uint8Array(88));
  return asSolanaSignature(Array.from(bytes, (byte) => BASE58[byte % BASE58.length]).join(""));
}

function mockTx(amount: Money, counterparty: Counterparty | null, rejection: string | null = null): TxResult {
  const signature = mockSignature();
  return {
    status: rejection === null ? "confirmed" : "failed",
    signature,
    explorerUrl: `https://explorer.solana.com/tx/${signature}?cluster=devnet`,
    amount,
    counterparty,
    blockedByChain: rejection !== null,
    error: rejection,
  };
}

/** Approvals the mock has handed out, so `getApproval` can find them again. In memory: gone when the process ends. */
const APPROVALS = new Map<string, Approval>();

/** One rule already running, so there is something to list and pause. In memory, like the approvals. */
const RULES: Rule[] = [
  {
    id: "00000000-0000-4000-8000-0000000000c1",
    name: "Buy 10 tUSD of tSOL every week",
    status: "active",
    params: { kind: "dca", spend: { token: TUSD, amount: "10000000" }, buy: TSOL, everySeconds: 604_800 },
    nextRunAt: new Date(Date.now() + 3 * 86_400_000).toISOString(),
    lastRunAt: new Date(Date.now() - 4 * 86_400_000).toISOString(),
    runCount: 3,
    createdAt: new Date(Date.now() - 25 * 86_400_000).toISOString(),
  },
];

function mockApproval(payload: ApprovalPayload, reason: string, simulation: Simulation | null): Approval {
  const id = crypto.randomUUID();
  const now = Date.now();
  const approval: Approval = {
    id,
    status: "pending",
    payload,
    reason,
    requestedVia: "chat",
    simulation,
    url: `${process.env.NEXT_PUBLIC_APP_URL ?? "http://localhost:3000"}/approve/${id}`,
    createdAt: new Date(now).toISOString(),
    expiresAt: new Date(now + 15 * 60_000).toISOString(),
    decidedAt: null,
    signature: null,
    explorerUrl: null,
    error: null,
  };
  APPROVALS.set(id, approval);
  return approval;
}

function allowance(): Allowance {
  const midnight = new Date();
  midnight.setUTCHours(24, 0, 0, 0);
  return {
    token: TUSD,
    periodLimit: DAILY_LIMIT.toString(),
    periodSeconds: 86_400,
    spent: SPENT_TODAY.toString(),
    remaining: REMAINING_TODAY.toString(),
    resetsAt: midnight.toISOString(),
    allowlistOnly: true,
    perTxLimit: null,
    state: "active",
  };
}

const warning = (code: Warning["code"], severity: Warning["severity"], message: string): Warning => ({ code, severity, message });

/** A swap quote travels inside its id, because the mock keeps no state between calls. */
const quotePayloadSchema = z.object({ sell: z.string(), buy: z.string(), sellAmount: z.string(), buyAmount: z.string(), expiresAt: z.string() });

export const mockWallet: WalletProvider = {
  async getOverview() {
    const sol = await getTokenInfo("SOL").catch(() => null);
    const solValue = sol ? (Number(SOL_HELD) / 1e9) * sol.priceUsd : null;
    const dollars = Number(BALANCE) / 1e6;
    const solChange = sol?.flows["24h"]?.priceChangePct ?? null;
    const change24hUsd = solValue !== null && solChange !== null ? solValue - solValue / (1 + solChange / 100) : null;
    const totalUsd = dollars + (solValue ?? 0);
    return {
      balance: { token: TUSD, amount: BALANCE.toString() },
      portfolio: {
        totalUsd,
        change24hUsd,
        change24hPct: change24hUsd === null ? null : (change24hUsd / (totalUsd - change24hUsd)) * 100,
        holdings: [
          { token: TUSD, amount: BALANCE.toString(), priceUsd: 1, valueUsd: dollars, change24hPct: 0 },
          { token: TSOL, amount: SOL_HELD.toString(), priceUsd: sol?.priceUsd ?? null, valueUsd: solValue, change24hPct: solChange },
        ],
        updatedAt: new Date().toISOString(),
      },
    };
  },

  async getAllowance() {
    return allowance();
  },

  async getHistory(_userId, limit) {
    const nika = CONTACTS[0];
    const nikaAddress = nika?.addresses[0];
    if (!nika || !nikaAddress) return [];
    const hoursAgo = (hours: number): string => new Date(Date.now() - hours * 3_600_000).toISOString();
    const base = { status: "confirmed" as const, signature: null, explorerUrl: null };
    return [
      {
        ...base,
        id: "00000000-0000-4000-8000-0000000000a1",
        type: "payment" as const,
        at: hoursAgo(3),
        signer: "ai_agent" as const,
        direction: "outgoing" as const,
        amount: { token: TUSD, amount: SPENT_TODAY.toString() },
        counterparty: { address: nikaAddress, name: nika.name, contactId: nika.id },
        memo: "logo sketch",
      },
      {
        ...base,
        id: "00000000-0000-4000-8000-0000000000a2",
        type: "swap" as const,
        at: hoursAgo(20),
        signer: "owner" as const,
        sold: { token: TUSD, amount: "50000000" },
        bought: { token: TSOL, amount: SOL_HELD.toString() },
      },
    ].slice(0, limit);
  },

  async listContacts() {
    return CONTACTS;
  },

  async findToken(_userId, symbol) {
    return tokenNamed(symbol);
  },

  /**
   * The real policy, on fake money:
   *   more than the wallet holds         → blocked by Lune: no transaction, nothing to approve
   *   saved contact, within today's cap  → sent with the AI key
   *   saved contact, over the cap        → owner approval
   *   not a saved contact, within cap    → refused by the server, owner approval (first-time recipient)
   *   not a saved contact, over the cap  → sent anyway so the chain's spend cap rejects it (the attack-demo path)
   */
  async pay(_userId, { to, amount, memo }): Promise<ActionOutcome> {
    const value = BigInt(amount.amount);
    const savedContact = CONTACTS.some((contact) => contact.id === to.contactId && contact.addresses.includes(to.address));
    const withinCap = value <= REMAINING_TODAY;
    const left = `${formatUnits(REMAINING_TODAY, TUSD.decimals)} tUSD`;
    if (value > BALANCE) {
      const message = `The wallet holds ${formatUnits(BALANCE, TUSD.decimals)} tUSD, less than this payment.`;
      return { kind: "blocked", blocked: { reason: "other", message, amount, counterparty: to } };
    }
    if (savedContact && withinCap) return { kind: "executed", tx: mockTx(amount, to) };
    if (!savedContact && !withinCap) {
      return { kind: "executed", tx: mockTx(amount, to, `Spend limit exceeded: the AI key may spend ${left} more today.`) };
    }
    const warnings: Warning[] = [];
    if (!savedContact) {
      warnings.push(warning("not_in_allowlist", "danger", "This address is not one of your saved contacts."));
      warnings.push(warning("first_time_recipient", "warning", "You have never paid this address."));
    }
    if (!withinCap) warnings.push(warning("exceeds_allowance", "warning", `Over what the AI may still spend today (${left}).`));
    if (value >= BALANCE) warnings.push(warning("drains_balance", "danger", "This sends your whole balance."));
    const simulation: Simulation = { ok: true, changes: [{ token: amount.token, delta: (-value).toString() }], warnings, error: null };
    const reason = savedContact ? "over the daily allowance" : "first-time recipient";
    return { kind: "approval_required", approval: mockApproval({ kind: "payment", to, amount, memo }, reason, simulation) };
  },

  async quoteSwap(_userId, { sell, buy, sellAmount }): Promise<SwapQuote> {
    const sellToken = tokenNamed(sell);
    const buyToken = tokenNamed(buy);
    if (!sellToken || !buyToken || sellToken === buyToken) throw new Error("The demo wallet can only swap between tUSD and tSOL.");
    const sol = await getTokenInfo("SOL");
    const sold = parseUnits(sellAmount, sellToken.decimals);
    const fee: Money = { token: sellToken, amount: feeOf(sold).toString() };
    // The fee comes off what is sold; the rest is traded at the market price.
    const tradedUnits = Number(formatUnits(sold - feeOf(sold), sellToken.decimals));
    const boughtUnits = sellToken === TUSD ? tradedUnits / sol.priceUsd : tradedUnits * sol.priceUsd;
    const bought = parseUnits(boughtUnits.toFixed(buyToken.decimals), buyToken.decimals);
    const held = sellToken === TUSD ? BALANCE : SOL_HELD;
    const expiresAt = new Date(Date.now() + 60_000).toISOString();
    const payload: z.infer<typeof quotePayloadSchema> = {
      sell: sellToken.symbol,
      buy: buyToken.symbol,
      sellAmount: sold.toString(),
      buyAmount: bought.toString(),
      expiresAt,
    };
    const received: Money = { token: buyToken, amount: bought.toString() };
    return {
      quoteId: Buffer.from(JSON.stringify(payload)).toString("base64url"),
      sell: { token: sellToken, amount: sold.toString() },
      buy: received,
      minReceived: received,
      fee,
      feeBps: FEE_BPS,
      priceImpactPct: 0.01,
      route: ROUTE,
      simulation: {
        ok: sold <= held,
        changes: [
          { token: sellToken, delta: (-sold).toString() },
          { token: buyToken, delta: bought.toString() },
        ],
        warnings: sold <= held ? [] : [warning("would_fail", "danger", `You only hold ${formatUnits(held, sellToken.decimals)} ${sellToken.symbol}.`)],
        error: sold <= held ? null : "insufficient funds",
        fees: { network: "sponsored", lune: fee },
      },
      expiresAt,
    };
  },

  async swap(_userId, { quoteId }): Promise<ActionOutcome> {
    const decoded: unknown = JSON.parse(Buffer.from(quoteId, "base64url").toString());
    const quote = quotePayloadSchema.parse(decoded);
    if (Date.parse(quote.expiresAt) < Date.now()) throw new Error("This quote expired. Get a new one with quote_swap.");
    const sellToken = TOKENS.find((token) => token.symbol === quote.sell) ?? TUSD;
    const buyToken = TOKENS.find((token) => token.symbol === quote.buy) ?? TSOL;
    const sell: Money = { token: sellToken, amount: quote.sellAmount };
    const buy: Money = { token: buyToken, amount: quote.buyAmount };
    const fee: Money = { token: sellToken, amount: feeOf(BigInt(quote.sellAmount)).toString() };
    if (sellToken === TUSD && BigInt(quote.sellAmount) <= REMAINING_TODAY) return { kind: "executed", tx: mockTx(sell, null) };
    const simulation: Simulation = {
      ok: true,
      changes: [
        { token: sellToken, delta: `-${quote.sellAmount}` },
        { token: buyToken, delta: quote.buyAmount },
      ],
      warnings: [warning("exceeds_allowance", "warning", "Over what the AI may spend on its own.")],
      error: null,
      fees: { network: "sponsored", lune: fee },
    };
    return {
      kind: "approval_required",
      approval: mockApproval({ kind: "swap", sell, buy, fee, priceImpactPct: 0.01, route: ROUTE }, "over the daily allowance", simulation),
    };
  },

  async listRules() {
    return RULES;
  },

  /** Like the real thing, the rule does not exist until the owner approves — and nobody approves in the mock. */
  async requestRule(_userId, { name, params }) {
    return mockApproval({ kind: "create_rule", name, params }, "new automation rule", null);
  },

  async pauseRule(_userId, ruleId) {
    const index = RULES.findIndex((rule) => rule.id === ruleId);
    const rule = RULES[index];
    if (!rule || rule.status !== "active") throw new Error("Only an active rule can be paused.");
    const paused: Rule = { ...rule, status: "paused", nextRunAt: null };
    RULES[index] = paused;
    return paused;
  },

  async getApproval(_userId, approvalId) {
    return APPROVALS.get(approvalId) ?? null;
  },
};
