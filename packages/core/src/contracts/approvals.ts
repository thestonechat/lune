/**
 * Approvals: anything that needs an owner signature. Created by the agent (over the allowance, recipient that is not
 * a saved contact, selling a token, new rule) or by the user (send, swap, save a contact, change the allowance, add a
 * device) — one mechanism for all of them. Most are settled by a transaction the owner signs; contact changes are owner-confirmed writes to Lune's
 * data and send no transaction (see signing.ts).
 *
 * Contacts decide who the AI may pay, so contact approvals only come from the owner's own app or extension
 * (`POST /api/contacts`). The agent can neither request nor confirm one.
 *
 *   GET  /api/approvals?status=pending → Approval[]
 *   GET  /api/approvals/:id            → Approval           (the id is the unguessable /approve/<id> link)
 *   POST /api/approvals/:id/prepare    ApprovalPrepareRequest → OwnerSignRequest
 *   POST /api/approvals/:id/submit     ApprovalSubmitRequest  → Approval (executed | failed)
 *   POST /api/approvals/:id/reject     → Approval (rejected)
 */
import { z } from "zod";
import { idSchema, moneySchema, solanaAddressSchema, solanaSignatureSchema, timestampSchema, tokenSchema, baseUnitsSchema } from "./common";
import { ownerSignatureSchema, ownerSignerSchema } from "./signing";
import { counterpartySchema, ruleParamsSchema, signerKindSchema, simulationSchema } from "./wallet";

/** Mirrors the `approval_status` enum. `executed` = signed by an owner and carried out (confirmed on-chain if it sends a transaction). */
export const approvalStatusSchema = z.enum(["pending", "approved", "rejected", "expired", "executed", "failed"]);
export type ApprovalStatus = z.infer<typeof approvalStatusSchema>;

/** Mirrors the `request_source` enum. */
export const requestSourceSchema = z.enum(["siri", "chat", "extension", "web", "merchant", "system"]);
export type RequestSource = z.infer<typeof requestSourceSchema>;

/** What is being approved — also the shape of the `approvals.payload` column. `kind` mirrors the `approval_kind` enum. */
export const approvalPayloadSchema = z.discriminatedUnion("kind", [
  z.object({ kind: z.literal("payment"), to: counterpartySchema, amount: moneySchema, memo: z.string().nullable() }),
  z.object({
    kind: z.literal("swap"),
    /** Everything that leaves the wallet, `fee` included. */
    sell: moneySchema,
    /** What arrives: the quoted amount, paid exactly or not at all. */
    buy: moneySchema,
    /** Lune's fee, part of `sell`. Absent only on swaps requested before there was one. */
    fee: moneySchema.optional(),
    priceImpactPct: z.number(),
    route: z.string(),
  }),
  /** Save a contact address = let the AI pay it inside its allowance. Owner-confirmed; no transaction. */
  z.object({
    kind: z.literal("add_contact_address"),
    contactName: z.string(),
    address: solanaAddressSchema,
    sourceUrl: z.url().nullable(),
  }),
  z.object({ kind: z.literal("remove_contact_address"), contactName: z.string(), address: solanaAddressSchema }),
  z.object({ kind: z.literal("create_rule"), name: z.string(), params: ruleParamsSchema }),
  z.object({
    kind: z.literal("update_allowance"),
    token: tokenSchema,
    /** null = first allowance (onboarding). */
    previousPeriodLimit: baseUnitsSchema.nullable(),
    periodLimit: baseUnitsSchema,
    periodSeconds: z.number().int().positive(),
  }),
  /** Add another owner device: it gets full control of the wallet. See pairing.ts for the two ways one is added. */
  z.object({
    kind: z.literal("add_signer"),
    signerKind: signerKindSchema.extract(["owner_passkey", "owner_device"]),
    label: z.string(),
    publicKey: z.string(),
    /**
     * true = the new device asked to join by itself ("I already have Lune"), it was not invited from a device that owns
     * the wallet. Anyone can ask, so warn wherever this approval is shown: approve only if you started it yourself.
     */
    requestedByNewDevice: z.boolean().optional(),
  }),
  z.object({ kind: z.literal("remove_signer"), signerId: idSchema, label: z.string().nullable() }),
]);
export type ApprovalPayload = z.infer<typeof approvalPayloadSchema>;
export type ApprovalKind = ApprovalPayload["kind"];

const CONTACT_KINDS: ReadonlySet<ApprovalKind> = new Set(["add_contact_address", "remove_contact_address"]);
const OWNER_SURFACES: ReadonlySet<RequestSource> = new Set(["extension", "web"]);

export const approvalSchema = z
  .object({
    id: idSchema,
    status: approvalStatusSchema,
    payload: approvalPayloadSchema,
    /** Why the owner is being asked: "over the daily allowance", "new recipient" … */
    reason: z.string().nullable(),
    requestedVia: requestSourceSchema,
    /** Simulated outcome for kinds that move funds; null otherwise. */
    simulation: simulationSchema.nullable(),
    /** Open this to approve: `${APP_URL}/approve/<id>`. */
    url: z.url(),
    createdAt: timestampSchema,
    expiresAt: timestampSchema,
    decidedAt: timestampSchema.nullable(),
    /** Set once a transaction was sent (executed, or failed on-chain). Stays null for contact changes. */
    signature: solanaSignatureSchema.nullable(),
    explorerUrl: z.url().nullable(),
    /** Why it failed. On a rejected one: set when it was not an owner who ended it ("The device withdrew its request."). */
    error: z.string().nullable(),
  })
  .refine((approval) => !CONTACT_KINDS.has(approval.payload.kind) || OWNER_SURFACES.has(approval.requestedVia), {
    path: ["requestedVia"],
    error: "Contacts can only be changed by the owner, in the app or the extension",
  });
export type Approval = z.infer<typeof approvalSchema>;

export const approvalPrepareRequestSchema = z.object({ signer: ownerSignerSchema });
export type ApprovalPrepareRequest = z.infer<typeof approvalPrepareRequestSchema>;

export const approvalSubmitRequestSchema = z.object({ signature: ownerSignatureSchema });
export type ApprovalSubmitRequest = z.infer<typeof approvalSubmitRequestSchema>;
