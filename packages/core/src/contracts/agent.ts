/**
 * The agent: one endpoint for Siri, PWA chat and the extension.
 *
 *   POST /api/agent  AgentRequest → AgentResponse
 *
 * `say` is what Siri speaks (≤ 2 short sentences). `cards` carry the detail for surfaces with a screen.
 */
import { z } from "zod";
import { approvalSchema } from "./approvals";
import { moneySchema, solanaSignatureSchema, timestampSchema, tokenSchema } from "./common";
import { allowanceSchema, counterpartySchema, portfolioSchema, ruleSchema, simulationSchema } from "./wallet";

export const agentRequestSchema = z.object({
  text: z.string().trim().min(1).max(2000),
  /** Session token (siri / extension / web). Sent in the body because a Siri Shortcut posts plain JSON. */
  token: z.string().min(1),
  /** Client-generated id; a retried request with the same id returns the first run's answer instead of acting twice. */
  clientRequestId: z.string().min(1).max(64).optional(),
});
export type AgentRequest = z.infer<typeof agentRequestSchema>;

export const agentCardSchema = z.discriminatedUnion("type", [
  /** Price history for a market explanation. Prices are mainnet USD. */
  z.object({
    type: z.literal("price_chart"),
    token: tokenSchema.pick({ symbol: true, name: true }),
    range: z.enum(["1h", "24h", "7d", "30d"]),
    priceUsd: z.number(),
    changePct: z.number(),
    /** `t` = unix milliseconds. */
    series: z.array(z.object({ t: z.number(), priceUsd: z.number() })),
  }),
  /** Where a market claim comes from. */
  z.object({
    type: z.literal("sources"),
    items: z.array(z.object({ title: z.string(), url: z.url(), publisher: z.string().nullable(), publishedAt: timestampSchema.nullable() })),
  }),
  /** What a transaction will do, from simulation — shown before anything is signed. */
  z.object({ type: z.literal("simulation"), title: z.string(), simulation: simulationSchema }),
  /** A transaction the agent sent. `status: "failed"` with `blockedByChain` is the on-chain allowance doing its job. */
  z.object({
    type: z.literal("tx_result"),
    status: z.enum(["confirmed", "failed"]),
    signature: solanaSignatureSchema,
    explorerUrl: z.url(),
    amount: moneySchema.nullable(),
    counterparty: counterpartySchema.nullable(),
    /** The smart-account program rejected it (limit exceeded / destination not allowed). */
    blockedByChain: z.boolean(),
    error: z.string().nullable(),
  }),
  /** The owner has to sign. Same object as GET /api/approvals/:id. */
  z.object({ type: z.literal("approval_request"), approval: approvalSchema }),
  z.object({ type: z.literal("rule"), rule: ruleSchema }),
  z.object({ type: z.literal("portfolio"), portfolio: portfolioSchema }),
  z.object({ type: z.literal("allowance"), allowance: allowanceSchema }),
]);
export type AgentCard = z.infer<typeof agentCardSchema>;

export const agentResponseSchema = z.object({
  say: z.string(),
  cards: z.array(agentCardSchema).optional(),
  /** Present when the owner must approve; the Shortcut opens it. */
  approvalUrl: z.url().optional(),
  /** Explorer link of the transaction this request produced. */
  txUrl: z.url().optional(),
});
export type AgentResponse = z.infer<typeof agentResponseSchema>;
