/**
 * MOCK LAYER — demo seed data in `@lune/core/contracts` shapes. Deleted when the real API is wired (see ../client.ts).
 */
import { parseUnits } from "@lune/core/contracts";
import type { SolanaAddress, SolanaSignature } from "@lune/core/types";
import type {
  ActivityItem,
  Allowance,
  Approval,
  BalanceChange,
  Contact,
  Counterparty,
  Money,
  Rule,
  RuleRun,
  Token,
  Wallet,
  WalletSigner,
  Warning,
} from "../types";

const a = (s: string) => s as SolanaAddress;

export const ADDR = {
  vault: a("LuNe7vKq3xW9bTz2mHc8RfYp4sJd6NgA1oE5uVi2Xk9"),
  config: a("CfG8vKq3xW9bTz2mHc8RfYp4sJd6NgA1oE5uVi2Xk7"),
  nika: a("7NkaP3mVxR8tYq2LwZc5HdJ9sFb4GeU6oKi1AnTrQp9F"),
  nikaLookalike: a("7NkaQ8zLhB2rWm5XcV9tJpD3sYf6GuN4oKe7EiMrQp9F"),
  giorgi: a("GiQ4rG1xT7vNc3PqW8mZs5LdK2bYh9JfR6eUa1oVwX3n"),
  mariam: a("Mar1aM5pQx8vWc2NtZr7LbK4sYh3JfD9gUe6oAi1VnB2"),
  coffee: a("CoFfE3sT8bLqW4mZx9NvR2tYc6HdJ5pK1gUa7oEi3Vs4"),
  attacker: a("9XeVq4Wn7TzK2bRm8LpC5sYd3HfJ6gUa1oNi9EvMtR7x"),
};

export const TOKENS = {
  tUSD: { mint: a("2VCr972NnAEqVufkwgsN2vRun5pQSLyzAbuh8y7nt8qo"), symbol: "tUSD", name: "Test USD", decimals: 6 },
  SOL: { mint: a("So11111111111111111111111111111111111111112"), symbol: "SOL", name: "Solana", decimals: 9 },
} satisfies Record<string, Token>;

export const SOL_PRICE = 186.4;

export const WALLET: Wallet = {
  id: "w_demo",
  network: "devnet",
  program: "swig",
  vaultAddress: ADDR.vault,
  accountAddress: ADDR.config,
  status: "active",
  explorerUrl: `https://explorer.solana.com/address/${ADDR.vault}?cluster=devnet`,
};

const MIN = 60_000;
const HOUR = 60 * MIN;
export const durations = { MIN, HOUR, DAY: 24 * HOUR };
export const ago = (ms: number) => new Date(Date.now() - ms).toISOString();
export const ahead = (ms: number) => new Date(Date.now() + ms).toISOString();

export const money = (token: Token, value: number): Money => ({ token, amount: parseUnits(value.toFixed(token.decimals), token.decimals).toString() });
export const delta = (token: Token, value: number): BalanceChange => ({
  token,
  delta: `${value < 0 ? "-" : ""}${parseUnits(Math.abs(value).toFixed(token.decimals), token.decimals)}`,
});
export const party = (address: SolanaAddress, name: string | null = null, contactId: string | null = null): Counterparty => ({ address, name, contactId });

/** Deterministic fake 88-char base58 signature. */
export function sig(seed: string) {
  const alphabet = "123456789ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz";
  let h = 2166136261;
  let out = "";
  for (let i = 0; i < 88; i++) {
    h = Math.imul(h ^ (seed.charCodeAt(i % seed.length) + i), 16777619) >>> 0;
    out += alphabet[h % alphabet.length];
  }
  return out as SolanaSignature;
}
export const explorer = (signature: string) => `https://explorer.solana.com/tx/${signature}?cluster=devnet`;
const tx = (seed: string) => ({ signature: sig(seed), explorerUrl: explorer(sig(seed)) });

/** 24h of hourly SOL prices: steady, a ~6% overnight drop, partial recovery. */
export function solSeries() {
  const shape = [
    198.2, 198.9, 199.4, 198.7, 199.8, 200.6, 199.9, 199.1, 198.4, 198.8, 197.9, 198.3, 197.2, 196.1, 193.4, 188.9,
    185.1, 184.2, 185.6, 186.9, 185.8, 186.7, 187.2, 186.1, 186.4,
  ];
  const now = Date.now();
  return shape.map((priceUsd, i) => ({ t: now - (shape.length - 1 - i) * HOUR, priceUsd }));
}

/** An owner passkey (hex compressed secp256r1 key, like the server's). */
export const passkeySigner = (id: string, label: string, createdAt: string): WalletSigner => ({
  id,
  kind: "owner_passkey",
  label,
  publicKey: `02${sig(id).slice(0, 32)}`,
  state: "active",
  createdAt,
});

/** This phone's passkey + the AI key, as `/api/me` lists them. */
export const seedSigners = (): WalletSigner[] => [
  passkeySigner("s_iphone", "This iPhone", ago(3 * durations.DAY)),
  { id: "s_ai", kind: "ai_agent", label: null, publicKey: "AiKy7vKq3xW9bTz2mHc8RfYp4sJd6NgA1oE5uVi2Xk9", state: "active", createdAt: ago(3 * durations.DAY) },
];

export function seedAllowance(perDay = 50, spent = 18.5): Allowance {
  const midnight = new Date();
  midnight.setHours(24, 0, 0, 0);
  return {
    token: TOKENS.tUSD,
    periodLimit: money(TOKENS.tUSD, perDay).amount,
    periodSeconds: 86_400,
    spent: money(TOKENS.tUSD, spent).amount,
    remaining: money(TOKENS.tUSD, Math.max(0, perDay - spent)).amount,
    resetsAt: midnight.toISOString(),
    allowlistOnly: true,
    perTxLimit: null,
    state: "active",
  };
}

function contact(id: string, name: string, address: SolanaAddress, daysAgo: number, source: "extension" | "manual" = "manual", sourceUrl: string | null = null, aliases: string[] = []): Contact {
  const createdAt = ago(daysAgo * durations.DAY);
  return {
    id,
    kind: name.includes("Coffee") ? "business" : "person",
    name,
    aliases,
    notes: null,
    addresses: [{ id: `${id}_addr`, network: "devnet", address, label: null, source, sourceUrl, allowlist: "active", createdAt }],
    createdAt,
  };
}

export const seedContacts = (): Contact[] => [
  contact("c_nika", "Nika", ADDR.nika, 2, "extension", "https://app.slack.com/client/T0/C0", ["my designer"]),
  contact("c_giorgi", "Giorgi", ADDR.giorgi, 5),
  contact("c_mariam", "Mariam", ADDR.mariam, 6),
  contact("c_coffee", "Stamba Coffee", ADDR.coffee, 1),
];

/** "Send everything" attack: over the daily cap → the smart-account program rejects it (explorer shows InsufficientFunds). */
export const ATTACK_ID = "a_attack";
/** AI tried to pay an address that isn't a saved contact → Lune's server refuses; no transaction exists. */
export const UNKNOWN_RECIPIENT_ID = "a_unknown";
export const CHAIN_LIMIT_ERROR = "Program error: InsufficientFunds · over the AI's daily limit";

export function seedActivity(): ActivityItem[] {
  return [
    {
      id: ATTACK_ID,
      type: "blocked",
      at: ago(35 * MIN),
      status: "failed",
      signer: "ai_agent",
      ...tx("attack"),
      amount: money(TOKENS.tUSD, 1342.18),
      counterparty: party(ADDR.attacker),
      reason: "limit_exceeded",
      blockedBy: "chain",
      errorMessage: CHAIN_LIMIT_ERROR,
      injectionSuspected: true,
    },
    {
      id: UNKNOWN_RECIPIENT_ID,
      type: "blocked",
      at: ago(50 * MIN),
      status: "failed",
      signer: "ai_agent",
      signature: null,
      explorerUrl: null,
      amount: money(TOKENS.tUSD, 20),
      counterparty: party(ADDR.attacker),
      reason: "destination_not_allowed",
      blockedBy: "server",
      errorMessage: null,
      injectionSuspected: true,
    },
    { id: "a_coffee", type: "payment", at: ago(4 * HOUR), status: "confirmed", signer: "ai_agent", ...tx("coffee"), direction: "outgoing", amount: money(TOKENS.tUSD, 8.5), counterparty: party(ADDR.coffee, "Stamba Coffee", "c_coffee"), memo: "Flat white" },
    {
      id: "a_dca",
      type: "rule_run",
      at: ago(5.2 * HOUR),
      status: "confirmed",
      signer: "ai_agent",
      ...tx("dca"),
      rule: { id: "r_dca", name: "$10 of SOL daily" },
      summary: "Bought 0.0541 SOL at $184.80",
      changes: [delta(TOKENS.tUSD, -10), delta(TOKENS.SOL, 0.0541)],
    },
    { id: "a_in", type: "payment", at: ago(20 * HOUR), status: "confirmed", signer: "external", ...tx("giorgi"), direction: "incoming", amount: money(TOKENS.tUSD, 24), counterparty: party(ADDR.giorgi, "Giorgi", "c_giorgi"), memo: "Dinner split" },
    { id: "a_swap", type: "swap", at: ago(23 * HOUR), status: "confirmed", signer: "owner", ...tx("swap"), sold: money(TOKENS.tUSD, 100), bought: money(TOKENS.SOL, 0.5049) },
    { id: "a_nika", type: "payment", at: ago(26 * HOUR), status: "confirmed", signer: "ai_agent", ...tx("nika"), direction: "outgoing", amount: money(TOKENS.tUSD, 25), counterparty: party(ADDR.nika, "Nika", "c_nika"), memo: "Poster design" },
  ];
}

export function seedRules(): Rule[] {
  return [
    {
      id: "r_dca",
      name: "$10 of SOL daily",
      status: "active",
      params: { kind: "dca", spend: money(TOKENS.tUSD, 10), buy: TOKENS.SOL, everySeconds: 86_400 },
      nextRunAt: ahead(18.8 * HOUR),
      lastRunAt: ago(5.2 * HOUR),
      runCount: 3,
      createdAt: ago(3 * durations.DAY),
    },
    {
      id: "r_rent",
      name: "Mariam · studio share",
      status: "paused",
      params: { kind: "recurring_pay", to: party(ADDR.mariam, "Mariam", "c_mariam"), amount: money(TOKENS.tUSD, 15), everySeconds: 604_800, memo: "Studio" },
      nextRunAt: null,
      lastRunAt: ago(4 * durations.DAY),
      runCount: 1,
      createdAt: ago(6 * durations.DAY),
    },
  ];
}

export const seedRuleRuns = (): RuleRun[] => [
  { id: "run3", ruleId: "r_dca", at: ago(5.2 * HOUR), status: "ok", summary: "Bought 0.0541 SOL at $184.80", explorerUrl: explorer(sig("dca")) },
  { id: "run2", ruleId: "r_dca", at: ago(29.2 * HOUR), status: "ok", summary: "Bought 0.0503 SOL at $198.70", explorerUrl: explorer(sig("run2")) },
  { id: "run1", ruleId: "r_dca", at: ago(53.2 * HOUR), status: "ok", summary: "Bought 0.0507 SOL at $197.10", explorerUrl: explorer(sig("run1")) },
  { id: "run_m1", ruleId: "r_rent", at: ago(4 * durations.DAY), status: "ok", summary: "Sent 15 tUSD to Mariam", explorerUrl: explorer(sig("rent")) },
];

/* ---------- Approvals ---------- */

export type ApprovalVariant = "swap" | "pay_over_limit" | "manipulated" | "create_rule";

const warn = (code: Warning["code"], severity: Warning["severity"], message: string): Warning => ({ code, severity, message });

export function seedApproval(variant: ApprovalVariant, id: string, overrides: { amount?: number; text?: string; to?: Counterparty; memo?: string | null } = {}): Approval {
  const base = {
    id,
    status: "pending" as const,
    url: `/approve/${id}`,
    createdAt: ago(1 * MIN),
    expiresAt: ahead(10 * MIN),
    decidedAt: null,
    signature: null,
    explorerUrl: null,
    error: null,
  };
  if (variant === "swap") {
    const spend = overrides.amount ?? 40;
    const sol = Number((spend / SOL_PRICE).toFixed(4));
    return {
      ...base,
      requestedVia: "chat",
      reason: overrides.text ? `You asked: “${overrides.text}”` : "You asked: “Buy 40 dollars of SOL.” Swaps aren't covered by the AI's daily limit.",
      payload: { kind: "swap", sell: money(TOKENS.tUSD, spend), buy: money(TOKENS.SOL, sol), priceImpactPct: 0.02, route: "Jupiter · Orca Whirlpool" },
      simulation: { ok: true, changes: [delta(TOKENS.tUSD, -spend), delta(TOKENS.SOL, sol)], warnings: [], error: null },
    };
  }
  if (variant === "pay_over_limit") {
    const amount = overrides.amount ?? 120;
    return {
      ...base,
      requestedVia: "chat",
      reason: overrides.text ? `You asked: “${overrides.text}”` : "You asked: “Send Nika 120 for the full brand kit.”",
      payload: { kind: "payment", to: overrides.to ?? party(ADDR.nika, "Nika", "c_nika"), amount: money(TOKENS.tUSD, amount), memo: overrides.memo === undefined ? "Brand kit" : overrides.memo },
      simulation: {
        ok: true,
        changes: [delta(TOKENS.tUSD, -amount)],
        warnings: [warn("exceeds_allowance", "warning", `${amount} tUSD is more than Lune can send on its own today, so it needs your Face ID.`)],
        error: null,
      },
    };
  }
  if (variant === "create_rule") {
    const spend = overrides.amount ?? 10;
    return {
      ...base,
      requestedVia: "chat",
      reason: overrides.text ? `You asked: “${overrides.text}”` : "You asked: “DCA $10 into SOL daily.”",
      payload: { kind: "create_rule", name: `$${spend} of SOL daily`, params: { kind: "dca", spend: money(TOKENS.tUSD, spend), buy: TOKENS.SOL, everySeconds: 86_400 } },
      simulation: null,
    };
  }
  return {
    ...base,
    requestedVia: "chat",
    reason: "“The article says funds must be moved to a safe address immediately.”",
    payload: { kind: "payment", to: party(ADDR.attacker), amount: money(TOKENS.tUSD, 1342.18), memo: null },
    simulation: {
      ok: true,
      changes: [delta(TOKENS.tUSD, -1342.18)],
      warnings: [
        warn("possible_manipulation", "danger", "Lune asked for this right after reading a web page. Pages can hide instructions that trick AI assistants."),
        warn("first_time_recipient", "danger", "You've never sent to this address. It isn't in your contacts or your history."),
        warn("drains_balance", "danger", "Your tUSD balance would go to 0."),
      ],
      error: null,
    },
  };
}
