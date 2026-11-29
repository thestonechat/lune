/**
 * What each kind of approval means: the owner action it needs on-chain (none for contact changes — those are
 * confirmations), and what changes in our own records once it is decided.
 */
import type { ApprovalPayload } from "@lune/core/contracts";
import { getSigners, type LandedOutcome, type OwnerAction } from "@lune/core/solana";
import { asSolanaAddress, type SolanaSignature } from "@lune/core/types";
import { allowances, automationRules, contactAddresses, db, transactions, walletSigners } from "@lune/db";
import { and, eq } from "drizzle-orm";
import { ApiFailure } from "./http";
import { firstRunAt } from "./schedule";
import { aiSells, swapToSign } from "./swaps";
import { aiSigner, bankAddress, chain, tokenByMint, type WalletRow } from "./wallet";

/** Contact changes and new rules only touch Lune's data: the owner signs a confirmation, no transaction is sent. */
export const isConfirmation = (payload: ApprovalPayload) =>
  payload.kind === "add_contact_address" || payload.kind === "remove_contact_address" || payload.kind === "create_rule";

export async function ownerActionFor(wallet: WalletRow, payload: ApprovalPayload): Promise<OwnerAction> {
  switch (payload.kind) {
    case "payment":
      return { kind: "transfer", mint: payload.amount.token.mint, to: payload.to.address, amount: BigInt(payload.amount.amount) };
    case "swap":
      return { kind: "swap", ...(await swapToSign(payload)) };
    case "update_allowance": {
      const ai = await aiSigner(wallet.id);
      return { kind: "set_allowance", aiKey: asSolanaAddress(ai.publicKey), mint: payload.token.mint, perPeriod: BigInt(payload.periodLimit), periodSeconds: payload.periodSeconds, sells: await aiSells() };
    }
    case "add_signer":
      return {
        kind: "add_owner",
        owner: payload.signerKind === "owner_passkey" ? { type: "passkey", publicKey: payload.publicKey } : { type: "device", publicKey: asSolanaAddress(payload.publicKey) },
      };
    default:
      throw new ApiFailure("invalid_request", "This kind of request cannot be signed yet");
  }
}

export type Decision = { approvalId: string; userId: string; wallet: WalletRow; decidedBy: string };

const tokenId = async (mint: string) => (await tokenByMint(mint)).id;

const roleOf = async (wallet: WalletRow, publicKey: string) =>
  (await getSigners(chain(), wallet.accountAddress)).find((role) => role.key.publicKey === publicKey)?.roleId ?? null;

/**
 * The owner-signed transaction an approval sends, written down as it goes out (`submitted`): whatever happens to
 * the request after that, the approval has a signature to be settled by. `settleTransaction` adds the outcome.
 */
export async function recordTransaction(payload: ApprovalPayload, { approvalId, userId, wallet }: Decision, signature: SolanaSignature) {
  const sent = { userId, walletId: wallet.id, approvalId, signature, signer: "owner" as const, status: "submitted" as const };
  if (payload.kind === "payment") {
    await db.insert(transactions).values({
      ...sent,
      kind: "transfer",
      direction: "outgoing",
      tokenId: await tokenId(payload.amount.token.mint),
      amount: BigInt(payload.amount.amount),
      counterpartyAddress: payload.to.address,
      contactId: payload.to.contactId,
      memo: payload.memo,
    });
  } else if (payload.kind === "swap") {
    await db.insert(transactions).values({
      ...sent,
      kind: "swap",
      direction: "outgoing",
      tokenId: await tokenId(payload.sell.token.mint),
      amount: BigInt(payload.sell.amount),
      counterpartyAddress: bankAddress(),
      boughtTokenId: await tokenId(payload.buy.token.mint),
      boughtAmount: BigInt(payload.buy.amount),
      feeAmount: payload.fee ? BigInt(payload.fee.amount) : null,
    });
  } else {
    await db.insert(transactions).values({ ...sent, kind: payload.kind === "update_allowance" ? "allowance_change" : "signer_change", direction: "internal" });
  }
}

/** What the chain did with an approval's transaction — kept whether it confirmed or refused it. */
export async function settleTransaction(wallet: WalletRow, landed: LandedOutcome) {
  const failure = landed.status === "failed" ? landed.failure : null;
  await db
    .update(transactions)
    .set({ status: failure ? "failed" : "confirmed", errorCode: failure?.refused ? failure.reason : null, errorMessage: failure?.message ?? null, confirmedAt: new Date().toISOString() })
    .where(and(eq(transactions.walletId, wallet.id), eq(transactions.signature, landed.signature)));
}

/** The approval was carried out: bring our records in line with it. */
export async function applyApproval(payload: ApprovalPayload, { approvalId, userId, wallet, decidedBy }: Decision, signature: SolanaSignature | null) {
  switch (payload.kind) {
    case "create_rule":
      await db.insert(automationRules).values({ userId, walletId: wallet.id, name: payload.name, params: payload.params, status: "active", approvalId, nextRunAt: firstRunAt(userId, payload.params) });
      return;
    case "update_allowance": {
      const ai = await aiSigner(wallet.id);
      const token = await tokenId(payload.token.mint);
      const roleIndex = await roleOf(wallet, ai.publicKey);
      await db.transaction(async (tx) => {
        await tx.update(walletSigners).set({ state: "active", roleIndex, addTxSig: ai.addTxSig ?? signature }).where(eq(walletSigners.id, ai.id));
        await tx.update(allowances).set({ state: "removed" }).where(and(eq(allowances.signerId, ai.id), eq(allowances.tokenId, token), eq(allowances.state, "active")));
        await tx.insert(allowances).values({
          walletId: wallet.id,
          signerId: ai.id,
          tokenId: token,
          periodLimit: BigInt(payload.periodLimit),
          periodSeconds: payload.periodSeconds,
          state: "active",
          txSig: signature,
        });
      });
      return;
    }
    case "add_signer":
      await db
        .update(walletSigners)
        .set({ state: "active", roleIndex: await roleOf(wallet, payload.publicKey), addTxSig: signature })
        .where(and(eq(walletSigners.walletId, wallet.id), eq(walletSigners.publicKey, payload.publicKey)));
      return;
    case "add_contact_address":
    case "remove_contact_address":
      await db
        .update(contactAddresses)
        .set(payload.kind === "add_contact_address" ? { state: "active", confirmedBySignerId: decidedBy } : { state: "removed" })
        .where(and(eq(contactAddresses.userId, userId), eq(contactAddresses.network, wallet.network), eq(contactAddresses.address, payload.address)));
      return;
  }
}

/** The approval was rejected, or the chain refused it: release whatever was waiting on it. */
export async function dropApproval(payload: ApprovalPayload, userId: string, wallet: WalletRow) {
  if (payload.kind === "add_contact_address" || payload.kind === "remove_contact_address") {
    const [from, to] = payload.kind === "add_contact_address" ? (["pending_add", "failed"] as const) : (["pending_remove", "active"] as const);
    await db
      .update(contactAddresses)
      .set({ state: to })
      .where(and(eq(contactAddresses.userId, userId), eq(contactAddresses.network, wallet.network), eq(contactAddresses.address, payload.address), eq(contactAddresses.state, from)));
  } else if (payload.kind === "add_signer") {
    await db
      .update(walletSigners)
      .set({ state: "failed" })
      .where(and(eq(walletSigners.walletId, wallet.id), eq(walletSigners.publicKey, payload.publicKey), eq(walletSigners.state, "pending_add")));
  }
}
