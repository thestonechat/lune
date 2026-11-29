import { z } from "zod";
import {
  baseUnitsSchema,
  idSchema,
  moneySchema,
  networkSchema,
  positiveBaseUnitsSchema,
  signedBaseUnitsSchema,
  solanaAddressSchema,
  solanaSignatureSchema,
  timestampSchema,
  tokenSchema,
} from "./common";

/**
 * Mirrors the `onchain_state` enum: pending_add → active → pending_remove → removed. For signers and the allowance it
 * follows the chain; for contact addresses it follows the owner's confirmation (they are not on-chain).
 */
export const onchainStateSchema = z.enum(["pending_add", "active", "pending_remove", "removed", "failed"]);
export type OnchainState = z.infer<typeof onchainStateSchema>;

// ── Wallet + signers ────────────────────────────────────────────────────────

export const walletSchema = z.object({
  id: idSchema,
  network: networkSchema,
  program: z.enum(["swig", "squads"]),
  /** THE wallet address: show it, deposit to it. Tokens sit in its associated token accounts. */
  vaultAddress: solanaAddressSchema,
  /** Smart-account config account (roles + limits). Never send funds here. */
  accountAddress: solanaAddressSchema,
  status: z.enum(["pending", "active", "closed"]),
  explorerUrl: z.url(),
});
export type Wallet = z.infer<typeof walletSchema>;

export const signerKindSchema = z.enum(["owner_passkey", "owner_device", "ai_agent", "recovery"]);
export type SignerKind = z.infer<typeof signerKindSchema>;

/** A key with a role on the smart account: owner devices (extension key, phone passkey) and the limited AI key. */
export const walletSignerSchema = z.object({
  id: idSchema,
  kind: signerKindSchema,
  /** "Arc extension", "iPhone" … null for the AI key. */
  label: z.string().nullable(),
  /** base58 ed25519 (owner_device, ai_agent) or hex compressed secp256r1 (owner_passkey). */
  publicKey: z.string(),
  state: onchainStateSchema,
  createdAt: timestampSchema,
});
export type WalletSigner = z.infer<typeof walletSignerSchema>;

// ── Balance + portfolio ─────────────────────────────────────────────────────

/**
 * A token in the wallet, at its market value. Every holding is a real token in the vault; on devnet they are test
 * tokens that follow the mainnet price of what they stand for, and the token's name says so ("Lune test SOL").
 */
export const holdingSchema = z.object({
  token: tokenSchema,
  amount: baseUnitsSchema,
  priceUsd: z.number().nullable(),
  valueUsd: z.number().nullable(),
  change24hPct: z.number().nullable(),
});
export type Holding = z.infer<typeof holdingSchema>;

export const portfolioSchema = z.object({
  totalUsd: z.number(),
  change24hUsd: z.number().nullable(),
  change24hPct: z.number().nullable(),
  holdings: z.array(holdingSchema),
  updatedAt: timestampSchema,
});
export type Portfolio = z.infer<typeof portfolioSchema>;

/** GET /api/wallet */
export const walletOverviewSchema = z.object({
  wallet: walletSchema,
  /** Spendable balance in the default token (what the AI means by "dollars"). */
  balance: moneySchema,
  portfolio: portfolioSchema,
});
export type WalletOverview = z.infer<typeof walletOverviewSchema>;

// ── AI allowance ────────────────────────────────────────────────────────────

/** What the AI key may spend on its own. `spent` / `remaining` / `resetsAt` are read from the chain, never summed from our ledger. */
export const allowanceSchema = z.object({
  token: tokenSchema,
  periodLimit: baseUnitsSchema,
  /** 86400 = per day. */
  periodSeconds: z.number().int().positive(),
  spent: baseUnitsSchema,
  remaining: baseUnitsSchema,
  /** When the on-chain window resets; null if nothing was spent in the current window. */
  resetsAt: timestampSchema.nullable(),
  /** AI may only pay saved contacts. Enforced by the server; the chain enforces the amount. */
  allowlistOnly: z.boolean(),
  /** Optional extra cap per payment. Server-enforced only. */
  perTxLimit: baseUnitsSchema.nullable(),
  state: onchainStateSchema,
});
export type Allowance = z.infer<typeof allowanceSchema>;

/** GET /api/allowance → null until the owner has granted one. PUT body below → an `update_allowance` approval. */
export const allowanceUpdateRequestSchema = z.object({
  periodLimit: positiveBaseUnitsSchema,
  periodSeconds: z.number().int().positive().default(86400),
});
export type AllowanceUpdateRequest = z.infer<typeof allowanceUpdateRequestSchema>;

// ── Simulation ("explain before you sign") ──────────────────────────────────

export const warningSchema = z.object({
  code: z.enum([
    "first_time_recipient",
    "not_in_allowlist",
    "exceeds_allowance",
    "lookalike_address",
    "drains_balance",
    "possible_manipulation",
    "unknown_token",
    "high_price_impact",
    "would_fail",
  ]),
  severity: z.enum(["info", "warning", "danger"]),
  message: z.string(),
});
export type Warning = z.infer<typeof warningSchema>;

/** Change to the wallet's own balance of one token: "-40000000" tUSD, "+210000000" tSOL. */
export const balanceChangeSchema = z.object({ token: tokenSchema, delta: signedBaseUnitsSchema });
export type BalanceChange = z.infer<typeof balanceChangeSchema>;

/** What an action costs besides the amounts it moves. */
export const feesSchema = z.object({
  /** The Solana network fee. Lune pays it for every transaction — the wallet never needs SOL. Show it as sponsored. */
  network: z.literal("sponsored"),
  /** Lune's own fee: charged on swaps only, in the token being sold, and already counted in `changes`. null = none. */
  lune: moneySchema.nullable(),
});
export type Fees = z.infer<typeof feesSchema>;

/** What will actually happen, computed by simulating the transaction — not what the AI claims. */
export const simulationSchema = z.object({
  /** false = the chain would reject this transaction as built. */
  ok: z.boolean(),
  changes: z.array(balanceChangeSchema),
  warnings: z.array(warningSchema),
  /** Program error text when `ok` is false. */
  error: z.string().nullable(),
  /** Absent only on requests filed before fees were shown. */
  fees: feesSchema.optional(),
});
export type Simulation = z.infer<typeof simulationSchema>;

// ── Automation rules ────────────────────────────────────────────────────────

export const counterpartySchema = z.object({
  address: solanaAddressSchema,
  /** Contact name when the address is saved. */
  name: z.string().nullable(),
  contactId: idSchema.nullable(),
});
export type Counterparty = z.infer<typeof counterpartySchema>;

export const ruleParamsSchema = z.discriminatedUnion("kind", [
  /** Buy `spend` worth of `buy` every period. */
  z.object({ kind: z.literal("dca"), spend: moneySchema, buy: tokenSchema, everySeconds: z.number().int().positive() }),
  /** Buy/sell `spend` worth of `token` once its price crosses `priceUsd`. */
  z.object({
    kind: z.literal("price_trigger"),
    token: tokenSchema,
    when: z.enum(["above", "below"]),
    priceUsd: z.number().positive(),
    side: z.enum(["buy", "sell"]),
    spend: moneySchema,
  }),
  /** Pay a contact every period. */
  z.object({
    kind: z.literal("recurring_pay"),
    to: counterpartySchema,
    amount: moneySchema,
    everySeconds: z.number().int().positive(),
    memo: z.string().nullable(),
  }),
  /** Every day at `at` on the user's clock ("08:00", 24-hour), the AI writes a brief into the chat. Moves no money. */
  z.object({ kind: z.literal("brief"), at: z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/) }),
]);
export type RuleParams = z.infer<typeof ruleParamsSchema>;
export type RuleKind = RuleParams["kind"];

/** Created by one owner approval; afterwards every run is signed by the AI key inside the on-chain allowance. */
export const ruleSchema = z.object({
  id: idSchema,
  name: z.string(),
  status: z.enum(["pending_approval", "active", "paused", "ended"]),
  params: ruleParamsSchema,
  nextRunAt: timestampSchema.nullable(),
  lastRunAt: timestampSchema.nullable(),
  runCount: z.number().int().nonnegative(),
  createdAt: timestampSchema,
});
export type Rule = z.infer<typeof ruleSchema>;

/** One run of a rule (GET /api/rules/runs, newest first). `skipped` = nothing to do that period: price not reached, allowance used up. */
export const ruleRunSchema = z.object({
  id: idSchema,
  ruleId: idSchema,
  at: timestampSchema,
  status: z.enum(["ok", "skipped", "failed"]),
  /** "Bought 10 tUSD of SOL" */
  summary: z.string(),
  /** The run's transaction, when it sent one. */
  explorerUrl: z.url().nullable(),
});
export type RuleRun = z.infer<typeof ruleRunSchema>;

// ── Activity feed ───────────────────────────────────────────────────────────

const activityBase = {
  id: idSchema,
  at: timestampSchema,
  status: z.enum(["pending", "confirmed", "failed"]),
  /** Who signed: the AI key (inside its allowance), an owner device, or someone else (incoming). */
  signer: z.enum(["ai_agent", "owner", "server", "external"]),
  signature: solanaSignatureSchema.nullable(),
  explorerUrl: z.url().nullable(),
};

export const activityItemSchema = z.discriminatedUnion("type", [
  z.object({
    ...activityBase,
    type: z.literal("payment"),
    direction: z.enum(["outgoing", "incoming"]),
    amount: moneySchema,
    counterparty: counterpartySchema,
    memo: z.string().nullable(),
  }),
  z.object({
    ...activityBase,
    type: z.literal("swap"),
    /** Everything that left the wallet, Lune's fee included. */
    sold: moneySchema,
    bought: moneySchema,
  }),
  /** One execution of an automation rule (DCA buy, triggered trade, recurring payment). */
  z.object({
    ...activityBase,
    type: z.literal("rule_run"),
    rule: ruleSchema.pick({ id: true, name: true }),
    summary: z.string(),
    changes: z.array(balanceChangeSchema),
  }),
  /**
   * Something the AI tried that was stopped. `blockedBy: "chain"` = over the on-chain allowance, with a failed
   * transaction to link to. `"server"` = never sent, e.g. `destination_not_allowed`: the recipient is not a saved contact.
   */
  z.object({
    ...activityBase,
    type: z.literal("blocked"),
    amount: moneySchema.nullable(),
    counterparty: counterpartySchema.nullable(),
    reason: z.enum(["destination_not_allowed", "limit_exceeded", "other"]),
    blockedBy: z.enum(["chain", "server"]),
    /** Raw program error, e.g. "custom program error: 0xbc0". */
    errorMessage: z.string().nullable(),
    /** The request that led here looked like a prompt injection. */
    injectionSuspected: z.boolean(),
  }),
]);
export type ActivityItem = z.infer<typeof activityItemSchema>;

/** GET /api/activity?cursor= — one item again by its id: GET /api/activity/:id → ActivityItem. */
export const activityPageSchema = z.object({ items: z.array(activityItemSchema), nextCursor: z.string().nullable() });
export type ActivityPage = z.infer<typeof activityPageSchema>;
