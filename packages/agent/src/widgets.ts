/**
 * Widgets: rich UI the agent puts in the chat. Browser-safe (zod + @lune/core/contracts only).
 *
 * Widgets are data-first: the model never types the numbers. Informational widgets are requested by reference
 * through `send_widget` ({ type: "price_chart", token, range }) and the server fills them from the same data its
 * tools return. Widgets about money moving (swap_quote, simulation, tx_result, blocked, approval_request, rule) are emitted
 * by the wallet tool itself, so the model can neither alter nor forget them.
 *
 * Shapes shared with `AgentCard` in @lune/core/contracts stay assignable to it (checked at the bottom).
 */
import {
  type AgentCard,
  allowanceSchema,
  approvalSchema,
  counterpartySchema,
  moneySchema,
  portfolioSchema,
  ruleSchema,
  simulationSchema,
  solanaSignatureSchema,
  swapQuoteSchema,
  timestampSchema,
} from "@lune/core/contracts";
import { z } from "zod";

export const priceRangeSchema = z.enum(["1h", "24h", "7d", "30d"]);
export type PriceRange = z.infer<typeof priceRangeSchema>;

/** A token as mainnet market data knows it (not the devnet token a wallet holds). `icon` = its logo image, when it has one. */
export const marketTokenSchema = z.object({
  symbol: z.string(),
  name: z.string(),
  mint: z.string(),
  icon: z.url().nullable(),
});
export type MarketToken = z.infer<typeof marketTokenSchema>;

/** A headline, or a page an answer is based on. The image and the source fields can each be missing. */
export const newsItemSchema = z.object({
  title: z.string(),
  url: z.url(),
  /** The source's name: the outlet ("CoinDesk"), or the site's domain when it is not a known outlet. */
  publisher: z.string().nullable(),
  publishedAt: timestampSchema.nullable(),
  summary: z.string().nullable(),
  /** The article's lead image, as the outlet's feed gives it. Often large: scale it down. */
  imageUrl: z.url().nullish(),
  /** The source's home page. */
  sourceUrl: z.url().nullish(),
  /** A small square icon of the source (its favicon, 64px). */
  sourceIconUrl: z.url().nullish(),
});
export type NewsItem = z.infer<typeof newsItemSchema>;

export const widgetSchema = z.discriminatedUnion("type", [
  /** Mainnet USD price history. `t` = unix milliseconds. `changePct` covers the whole range. */
  z.object({
    type: z.literal("price_chart"),
    token: marketTokenSchema,
    range: priceRangeSchema,
    priceUsd: z.number(),
    changePct: z.number(),
    highUsd: z.number(),
    lowUsd: z.number(),
    series: z.array(z.object({ t: z.number(), priceUsd: z.number() })),
  }),
  /** Token snapshot + safety facts. `notes` are plain statements derived from on-chain data, never advice. */
  z.object({
    type: z.literal("token"),
    token: marketTokenSchema,
    priceUsd: z.number(),
    change24hPct: z.number().nullable(),
    marketCapUsd: z.number().nullable(),
    volume24hUsd: z.number().nullable(),
    liquidityUsd: z.number().nullable(),
    holders: z.number().nullable(),
    /** On Jupiter's verified list. */
    verified: z.boolean(),
    notes: z.array(z.string()),
  }),
  z.object({ type: z.literal("news"), topic: z.string().nullable(), items: z.array(newsItemSchema) }),
  /** Where a market claim comes from. Every url was returned by a tool in this conversation. */
  z.object({ type: z.literal("sources"), items: z.array(newsItemSchema.omit({ summary: true })) }),
  z.object({ type: z.literal("portfolio"), portfolio: portfolioSchema }),
  z.object({ type: z.literal("allowance"), allowance: allowanceSchema }),
  /**
   * A swap quote (`SwapQuote` in @lune/core/contracts) with its simulated outcome, shown before anything is signed.
   * It is exact: `buy` is what arrives, or the swap is refused. `sell` is everything that leaves the wallet.
   */
  z.object({
    type: z.literal("swap_quote"),
    quoteId: z.string(),
    sell: moneySchema,
    buy: moneySchema,
    /** Lune's fee: part of `sell`, in its token. Show it with its rate ("Lune fee 0.02 tUSD · 0.1%"). Absent only on quotes from before there was one. */
    fee: swapQuoteSchema.shape.fee.optional(),
    /** The fee's rate in basis points (10 = 0.1%). */
    feeBps: swapQuoteSchema.shape.feeBps.optional(),
    priceImpactPct: z.number(),
    route: z.string(),
    simulation: simulationSchema,
    expiresAt: timestampSchema,
  }),
  /** What a transaction will do, from simulation ("explain before you sign"). */
  z.object({ type: z.literal("simulation"), title: z.string(), simulation: simulationSchema }),
  /**
   * A transaction the agent sent. `failed` + `blockedByChain` is the on-chain allowance doing its job: the spend cap
   * refused it. `error` is the network's own technical text, for a details view; the UI writes the sentence from
   * `status`, `blockedByChain`, `amount` and `counterparty`.
   */
  z.object({
    type: z.literal("tx_result"),
    status: z.enum(["confirmed", "failed"]),
    signature: solanaSignatureSchema,
    explorerUrl: z.url(),
    amount: moneySchema.nullable(),
    counterparty: counterpartySchema.nullable(),
    /** A swap only: what `amount` bought, and Lune's fee, which is part of `amount`. These are the amounts that were traded. */
    bought: moneySchema.optional(),
    fee: moneySchema.optional(),
    blockedByChain: z.boolean(),
    error: z.string().nullable(),
  }),
  /**
   * Lune's server refused something the AI tried, before any transaction existed: there is no signature and
   * nothing to look up on-chain. (A transaction the chain itself rejected is a `tx_result` with `blockedByChain`.)
   * Fields only: the UI writes the sentence from `reason`, `amount` and `counterparty`.
   */
  z.object({
    type: z.literal("blocked"),
    reason: z.enum(["destination_not_allowed", "limit_exceeded", "other"]),
    /** @deprecated No longer sent. Only widgets stored before the UI wrote its own sentence carry it. */
    message: z.string().optional(),
    amount: moneySchema.nullable(),
    counterparty: counterpartySchema.nullable(),
  }),
  /** The owner has to sign. Same object as GET /api/approvals/:id. */
  z.object({ type: z.literal("approval_request"), approval: approvalSchema }),
  z.object({ type: z.literal("rule"), rule: ruleSchema }),
]);
export type Widget = z.infer<typeof widgetSchema>;
export type WidgetType = Widget["type"];
export type WidgetOf<Type extends WidgetType> = Extract<Widget, { type: Type }>;

/** Compile-time guard: every widget type that also exists as an `AgentCard` must stay renderable by card UI. */
type SharedType = Extract<WidgetType, AgentCard["type"]>;
type CardCompatible = { [Type in SharedType]: WidgetOf<Type> extends Extract<AgentCard, { type: Type }> ? true : never }[SharedType];
true satisfies CardCompatible;
