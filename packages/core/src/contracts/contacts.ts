/**
 * Contacts: who the AI may pay. "The AI only pays saved contacts" is the server's rule (the chain enforces the
 * spending cap, not the recipient). Saving or removing an address is therefore the owner's decision: it creates an
 * approval that an owner device confirms with a signature — no transaction. Nothing the agent can call changes contacts.
 *
 *   GET    /api/contacts                    → Contact[]
 *   POST   /api/contacts/check              LookalikeCheckRequest → LookalikeCheck   (call before showing "save")
 *   POST   /api/contacts                    SaveContactRequest    → SaveContactResponse (approval to confirm)
 *   DELETE /api/contacts/addresses/:id      → Approval (remove_contact_address)
 *   POST   /api/contacts/suggest-name       SuggestNameRequest    → SuggestNameResponse (prefills the save card)
 */
import { z } from "zod";
import { approvalSchema } from "./approvals";
import { idSchema, lineSchema, networkSchema, solanaAddressSchema, textSchema, timestampSchema } from "./common";
import { onchainStateSchema, warningSchema } from "./wallet";

/** Mirrors the `contact_kind` enum. */
export const contactKindSchema = z.enum(["person", "business", "merchant"]);
/** Mirrors the `address_source` enum. */
export const addressSourceSchema = z.enum(["extension", "manual", "qr", "merchant", "contact_share", "seed"]);
export type AddressSource = z.infer<typeof addressSourceSchema>;

export const contactAddressSchema = z.object({
  id: idSchema,
  network: networkSchema,
  address: solanaAddressSchema,
  label: z.string().nullable(),
  source: addressSourceSchema,
  /** Page it was saved from (Slack, invoice …). */
  sourceUrl: z.url().nullable(),
  /**
   * Whether the AI may pay this address. This list lives in Lune's database and the server enforces it — it is NOT
   * on-chain (the chain only enforces the spending cap). `pending_add` = saved, waiting for an owner device to
   * confirm · `active` = confirmed: the AI can pay it inside its allowance · `pending_remove` → `removed`.
   */
  allowlist: onchainStateSchema,
  createdAt: timestampSchema,
});
export type ContactAddress = z.infer<typeof contactAddressSchema>;

export const contactSchema = z.object({
  id: idSchema,
  kind: contactKindSchema,
  name: z.string(),
  /** "mom", "my designer" — how the AI resolves names. */
  aliases: z.array(z.string()),
  notes: z.string().nullable(),
  addresses: z.array(contactAddressSchema),
  createdAt: timestampSchema,
});
export type Contact = z.infer<typeof contactSchema>;

export const lookalikeCheckRequestSchema = z.object({ address: solanaAddressSchema });
export type LookalikeCheckRequest = z.infer<typeof lookalikeCheckRequestSchema>;

/** Address-poisoning check: does this address imitate one the user already knows? */
export const lookalikeCheckSchema = z.object({
  address: solanaAddressSchema,
  /** known = exactly a saved contact address · lookalike = shares a prefix/suffix with one but differs · new = neither. */
  verdict: z.enum(["new", "known", "lookalike"]),
  /** The addresses it resembles (or equals, for `known`). */
  matches: z.array(
    z.object({
      address: solanaAddressSchema,
      /** Contact it belongs to; null when it was only seen in transaction history. */
      contact: contactSchema.pick({ id: true, name: true }).nullable(),
      sharedPrefix: z.number().int().nonnegative(),
      sharedSuffix: z.number().int().nonnegative(),
    }),
  ),
  warnings: z.array(warningSchema),
});
export type LookalikeCheck = z.infer<typeof lookalikeCheckSchema>;

export const saveContactRequestSchema = z.object({
  /** Add the address to this existing contact instead of creating one. */
  contactId: idSchema.optional(),
  name: lineSchema.trim().min(1).max(64),
  address: solanaAddressSchema,
  label: lineSchema.max(64).optional(),
  source: addressSourceSchema,
  sourceUrl: z.url().optional(),
  /** Text around the address at save time. */
  sourceContext: textSchema.max(500).optional(),
});
export type SaveContactRequest = z.infer<typeof saveContactRequestSchema>;

export const saveContactResponseSchema = z.object({
  contact: contactSchema,
  /** `add_contact_address` approval — run it through prepare/submit; the AI can pay the address once an owner device confirmed it. */
  approval: approvalSchema,
  lookalike: lookalikeCheckSchema,
});
export type SaveContactResponse = z.infer<typeof saveContactResponseSchema>;

// ── Name suggestion (select-to-save) ────────────────────────────────────────

/** Stands in for the selected address in `SuggestNameRequest.text`: the address itself is never sent. */
export const ADDRESS_MARK = "[ADDRESS]";
/** Stands in for every other address in the text. */
export const OTHER_ADDRESS_MARK = "[OTHER ADDRESS]";

/** Page text around a selected address, read from the DOM. All of it is untrusted page content. */
export const suggestNameRequestSchema = z.object({
  /** Page title. */
  page: z.string().max(200),
  /** The nearest author / display name shown before the address, when the page marks one. */
  author: z.string().max(80).nullable(),
  /** The message, row or paragraph around the address, with the address replaced by ADDRESS_MARK. */
  text: z
    .string()
    .max(1500)
    .refine((text) => text.includes(ADDRESS_MARK), `text must contain ${ADDRESS_MARK}`),
});
export type SuggestNameRequest = z.infer<typeof suggestNameRequestSchema>;

/**
 * A suggested contact name: one line of plain text — letters, digits, spaces and `.'’&-` — with no link, domain or
 * address-like run in it.
 */
export const suggestedNameSchema = z
  .string()
  .trim()
  .min(2)
  .max(32)
  .regex(/^[\p{L}\p{N}][\p{L}\p{M}\p{N} .'’&-]*$/u, "Plain text only")
  .refine((name) => !/[\p{L}\p{N}]\.[\p{L}]{2}/u.test(name), "No links or domains")
  .refine((name) => !/[\p{L}\p{N}]{24}/u.test(name), "No addresses");

/** `name` is null when the page does not clearly say whose address it is. */
export const suggestNameResponseSchema = z.object({ name: suggestedNameSchema.nullable() });
export type SuggestNameResponse = z.infer<typeof suggestNameResponseSchema>;
