/**
 * Contacts: who the AI may pay. Saving or removing an address is the owner's decision — it opens an approval that
 * an owner key confirms (see approvals.ts); only `active` addresses count. Nothing in the agent's reach writes here.
 */
import type { Contact, LookalikeCheck, SaveContactRequest, SaveContactResponse, Approval } from "@lune/core/contracts";
import type { SolanaAddress } from "@lune/core/types";
import { contactAddresses, contacts, db, transactions } from "@lune/db";
import { and, asc, eq, inArray, isNotNull, isNull } from "drizzle-orm";
import { findLookalike } from "@/lib/lookalike";
import { createApproval, withdrawContactSaves } from "./approvals";
import { ApiFailure, iso } from "./http";
import { ownerSurface, type SessionContext } from "./session";
import { loadWallet } from "./wallet";

/** Addresses that are saved or on their way in or out — everything except rejected and removed ones. */
const LIVE = ["pending_add", "active", "pending_remove"] as const;

/** Contacts that still have an address, each with its addresses. */
export async function listContacts(userId: string): Promise<Contact[]> {
  const rows = await db
    .select({ contact: contacts, address: contactAddresses })
    .from(contactAddresses)
    .innerJoin(contacts, eq(contactAddresses.contactId, contacts.id))
    .where(and(eq(contactAddresses.userId, userId), inArray(contactAddresses.state, LIVE), isNull(contacts.deletedAt)))
    .orderBy(asc(contacts.name), asc(contactAddresses.createdAt));
  const byId = new Map<string, Contact>();
  for (const { contact, address } of rows) {
    const entry = byId.get(contact.id) ?? {
      id: contact.id,
      kind: contact.kind,
      name: contact.name,
      aliases: contact.aliases,
      notes: contact.notes,
      addresses: [],
      createdAt: iso(contact.createdAt),
    };
    entry.addresses.push({
      id: address.id,
      network: address.network,
      address: address.address,
      label: address.label,
      source: address.source,
      sourceUrl: address.sourceUrl,
      allowlist: address.state,
      createdAt: iso(address.createdAt),
    });
    byId.set(contact.id, entry);
  }
  return [...byId.values()];
}

/** Address-poisoning check against everything the user already knows: saved addresses and addresses a payment of theirs reached. */
export async function checkAddress(userId: string, address: SolanaAddress): Promise<LookalikeCheck> {
  const [saved, paid] = await Promise.all([
    listContacts(userId),
    db
      .selectDistinct({ address: transactions.counterpartyAddress })
      .from(transactions)
      .where(and(eq(transactions.userId, userId), eq(transactions.kind, "transfer"), inArray(transactions.status, ["confirmed", "finalized"]), isNotNull(transactions.counterpartyAddress))),
  ]);
  const known = [
    // Saved means confirmed by an owner key: an address still waiting for that (the owner may have backed out) is not known yet.
    ...saved.flatMap((contact) =>
      contact.addresses.filter((entry) => entry.allowlist !== "pending_add").map((entry) => ({ address: entry.address, contact: { id: contact.id, name: contact.name } })),
    ),
    ...paid.flatMap((row) => (row.address ? [{ address: row.address, contact: null }] : [])),
  ];
  const exact = known.find((entry) => entry.address === address && entry.contact);
  if (exact) return { address, verdict: "known", matches: [{ ...exact, sharedPrefix: address.length, sharedSuffix: address.length }], warnings: [] };

  const lookalike = findLookalike(address, known);
  if (lookalike) {
    const { match, sharedPrefix, sharedSuffix } = lookalike;
    const whose = match.contact ? `${match.contact.name}'s address` : "an address you have paid before";
    return {
      address,
      verdict: "lookalike",
      matches: [{ ...match, sharedPrefix, sharedSuffix }],
      warnings: [{ code: "lookalike_address", severity: "danger", message: `This address looks like ${whose} but is a different one. Check every character.` }],
    };
  }
  const seen = known.some((entry) => entry.address === address);
  return {
    address,
    verdict: "new",
    matches: [],
    warnings: seen ? [] : [{ code: "first_time_recipient", severity: "info", message: "You have never paid this address before." }],
  };
}

export async function saveContact(session: SessionContext, input: SaveContactRequest): Promise<SaveContactResponse> {
  const requestedVia = ownerSurface(session);
  const { userId } = session;
  const wallet = await loadWallet(userId);
  const lookalike = await checkAddress(userId, input.address);
  // Saved again before the owner confirmed it (they backed out, or left the page): this request replaces that one.
  await withdrawContactSaves(userId, input.address);

  const contactId = await db.transaction(async (tx) => {
    const [existing] = await tx
      .select({ id: contactAddresses.id, state: contactAddresses.state })
      .from(contactAddresses)
      .where(and(eq(contactAddresses.userId, userId), eq(contactAddresses.network, wallet.network), eq(contactAddresses.address, input.address)));
    if (existing?.state === "active" || existing?.state === "pending_remove") throw new ApiFailure("conflict", "This address is already saved");

    const [contact] = input.contactId
      ? await tx.select({ id: contacts.id }).from(contacts).where(and(eq(contacts.id, input.contactId), eq(contacts.userId, userId), isNull(contacts.deletedAt)))
      : await tx.insert(contacts).values({ userId, name: input.name }).returning({ id: contacts.id });
    if (!contact) throw new ApiFailure("not_found", "No such contact");

    const saved = {
      contactId: contact.id,
      label: input.label ?? null,
      source: input.source,
      sourceUrl: input.sourceUrl ?? null,
      sourceContext: input.sourceContext ?? null,
      state: "pending_add" as const,
      confirmedBySignerId: null,
    };
    // A rejected, removed or never confirmed address is saved again in place (one row per address).
    if (existing) await tx.update(contactAddresses).set(saved).where(eq(contactAddresses.id, existing.id));
    else await tx.insert(contactAddresses).values({ ...saved, userId, network: wallet.network, address: input.address });
    return contact.id;
  });

  const contact = (await listContacts(userId)).find((entry) => entry.id === contactId);
  if (!contact) throw new Error("Saved contact was not found");
  const approval = await createApproval({
    userId,
    walletId: wallet.id,
    payload: { kind: "add_contact_address", contactName: contact.name, address: input.address, sourceUrl: input.sourceUrl ?? null },
    reason: lookalike.verdict === "lookalike" ? "This address looks like one you already know" : null,
    requestedVia,
  });
  return { contact, approval, lookalike };
}

/** DELETE /api/contacts/addresses/:id — the AI keeps paying the address until an owner key confirms the removal. */
export async function removeContactAddress(session: SessionContext, addressId: string): Promise<Approval> {
  const requestedVia = ownerSurface(session);
  const wallet = await loadWallet(session.userId);
  const [removed] = await db
    .update(contactAddresses)
    .set({ state: "pending_remove" })
    .where(and(eq(contactAddresses.id, addressId), eq(contactAddresses.userId, session.userId), eq(contactAddresses.state, "active")))
    .returning({ address: contactAddresses.address, contactId: contactAddresses.contactId });
  if (!removed) throw new ApiFailure("not_found", "No such saved address");
  const [contact] = await db.select({ name: contacts.name }).from(contacts).where(eq(contacts.id, removed.contactId));
  return createApproval({
    userId: session.userId,
    walletId: wallet.id,
    payload: { kind: "remove_contact_address", contactName: contact?.name ?? "", address: removed.address },
    reason: null,
    requestedVia,
  });
}
