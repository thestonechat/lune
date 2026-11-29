/**
 * Send: the owner moves tokens out of the wallet themselves (the "Send" button). It is an approval like any other —
 * the owner's key signs it, the AI's allowance is not involved.
 *
 *   POST /api/contacts/check   LookalikeCheckRequest → LookalikeCheck   live check of the recipient while it is typed
 *                                                                        (400 = not a Solana address · known · lookalike · new)
 *   POST /api/send             SendRequest → Approval (`payment`)       then prepare → sign → submit (approvals.ts)
 *
 * The approval carries the simulated balance change, warnings (`lookalike_address`, `first_time_recipient`,
 * `drains_balance`) and `simulation.fees`: the network fee is sponsored by Lune and sending costs nothing else.
 * More than the wallet holds, a token it does not know or a contact without a confirmed address is refused with
 * `invalid_request` and a sentence for the user: nothing is created.
 *
 * Receive needs no endpoint: show `wallet.vaultAddress` from GET /api/wallet (its `portfolio.holdings` are the
 * tokens and balances).
 */
import { z } from "zod";
import { idSchema, lineSchema, positiveBaseUnitsSchema, solanaAddressSchema } from "./common";

export const sendRequestSchema = z.object({
  /** A Solana address, or a saved contact — paid at its confirmed address on the wallet's network. */
  to: z.union([z.object({ address: solanaAddressSchema }), z.object({ contactId: idSchema })]),
  /** Any token the wallet holds (GET /api/wallet → portfolio.holdings, or GET /api/swap/tokens). */
  mint: solanaAddressSchema,
  /** Base units of that token. */
  amount: positiveBaseUnitsSchema,
  memo: lineSchema.trim().max(120).optional(),
});
export type SendRequest = z.infer<typeof sendRequestSchema>;
