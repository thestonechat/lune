/**
 * Send: the owner's own transfer out of the wallet (the Send button). Nothing is decided here — it files the
 * `payment` approval the owner then signs, with what it will do and what to look out for.
 */
import { formatUnits, type Approval, type Counterparty, type SendRequest, type Warning } from "@lune/core/contracts";
import { getBalance, simulateTransfer } from "@lune/core/solana";
import { contactAddresses, contacts, db, tokens } from "@lune/db";
import { and, asc, eq, isNull } from "drizzle-orm";
import { requestApprovalOnce } from "./approvals";
import { checkAddress } from "./contacts";
import { ApiFailure } from "./http";
import { preview, savedContact, warn } from "./payments";
import { ownerSurface, type SessionContext } from "./session";
import { chain, loadWallet, toToken, type WalletRow } from "./wallet";

/** Who is being paid: the address as given, or a contact's confirmed address on the wallet's network. */
async function recipient(userId: string, wallet: WalletRow, to: SendRequest["to"]): Promise<Counterparty> {
  if ("address" in to) {
    const contact = await savedContact(userId, to.address);
    return { address: to.address, name: contact?.name ?? null, contactId: contact?.id ?? null };
  }
  const [saved] = await db
    .select({ address: contactAddresses.address, name: contacts.name })
    .from(contactAddresses)
    .innerJoin(contacts, eq(contactAddresses.contactId, contacts.id))
    .where(and(eq(contactAddresses.userId, userId), eq(contactAddresses.contactId, to.contactId), eq(contactAddresses.network, wallet.network), eq(contactAddresses.state, "active"), isNull(contacts.deletedAt)))
    .orderBy(asc(contactAddresses.createdAt))
    .limit(1);
  if (!saved) throw new ApiFailure("invalid_request", "This contact has no confirmed address to send to.");
  return { address: saved.address, name: saved.name, contactId: to.contactId };
}

/** POST /api/send. */
export async function requestSend(session: SessionContext, input: SendRequest): Promise<Approval> {
  const requestedVia = ownerSurface(session);
  const { userId } = session;
  const wallet = await loadWallet(userId);
  const [token] = await db.select().from(tokens).where(and(eq(tokens.mint, input.mint), eq(tokens.network, wallet.network)));
  if (!token) throw new ApiFailure("invalid_request", "The wallet does not know this token.");
  const value = BigInt(input.amount);
  if (value <= 0n) throw new ApiFailure("invalid_request", "The amount to send must be more than zero.");
  const to = await recipient(userId, wallet, input.to);
  if (to.address === wallet.vaultAddress || to.address === wallet.accountAddress) throw new ApiFailure("invalid_request", "That is this wallet's own address.");

  const [held, check] = await Promise.all([getBalance(chain(), wallet.vaultAddress, token.mint), checkAddress(userId, to.address)]);
  const show = (amount: bigint) => `${formatUnits(amount, token.decimals)} ${token.symbol}`;
  if (value > held) throw new ApiFailure("invalid_request", `You hold ${show(held)}, less than this.`);
  // A lookalike of an address the owner knows, or one they have never paid — nothing for a saved contact.
  const warnings: Warning[] = [...check.warnings];
  if (value === held) warnings.push(warn("drains_balance", "warning", `This sends all the ${token.symbol} you hold.`));

  const transfer = { mint: token.mint, to: to.address, amount: value };
  const amount = { token: toToken(token), amount: input.amount };
  return requestApprovalOnce({
    userId,
    walletId: wallet.id,
    payload: { kind: "payment", to, amount, memo: input.memo ?? null },
    reason: null,
    requestedVia,
    simulation: await preview(wallet, (device) => simulateTransfer(chain(), wallet.accountAddress, device, transfer), [{ token: amount.token, delta: (-value).toString() }], null, warnings),
  });
}
