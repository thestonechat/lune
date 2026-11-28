/**
 * Send's pure state and helpers: who it goes to, which token, what was typed and in which unit. No React Query — each
 * app feeds it contacts, activity and holdings. Base units leave through `toSendRequest` only.
 */
import type { ActivityItem, Contact, ContactAddress, Counterparty, Holding } from "@lune/core/contracts";
import type { SolanaAddress } from "@lune/core/types";
import { useMemo, useReducer } from "react";
import { type AmountUnit, baseUnitsToEntry, cleanAmount, convertEntry, entryToBaseUnits, type KeypadKey, pressKey, unitDecimals } from "../amount";
import type { SendRequest } from "../types";

/** A token the wallet can send: what it holds and its price (`token.iconUrl` is its logo). */
export type SendToken = Pick<Holding, "token" | "amount" | "priceUsd">;

export interface SendDraft {
  /** The recipient field's text (kept when going back from the amount). */
  query: string;
  /** Chosen recipient; null = still on the recipient step. */
  recipient: Counterparty | null;
  mint: SolanaAddress | null;
  /** The amount as typed, in `unit`. */
  entry: string;
  unit: AmountUnit;
}

type Action =
  | { type: "query"; text: string }
  | { type: "pick"; recipient: Counterparty | null }
  | { type: "token"; mint: SolanaAddress }
  | { type: "press"; key: KeypadKey; token: SendToken }
  | { type: "type"; text: string; token: SendToken }
  | { type: "toggle"; token: SendToken }
  | { type: "max"; token: SendToken }
  | { type: "clear" }
  | { type: "reset" };

const EMPTY: SendDraft = { query: "", recipient: null, mint: null, entry: "", unit: "token" };

function reduce(draft: SendDraft, action: Action): SendDraft {
  switch (action.type) {
    case "query":
      return draft.query === action.text ? draft : { ...draft, query: action.text };
    case "pick":
      return { ...draft, recipient: action.recipient };
    case "token":
      return draft.mint === action.mint ? draft : { ...draft, mint: action.mint, entry: "" };
    case "press":
      return { ...draft, entry: pressKey(draft.entry, action.key, unitDecimals(draft.unit, action.token.token.decimals)) };
    case "type":
      return { ...draft, entry: cleanAmount(action.text, unitDecimals(draft.unit, action.token.token.decimals)) };
    case "toggle": {
      const { token, priceUsd } = action.token;
      return priceUsd ? { ...draft, unit: draft.unit === "usd" ? "token" : "usd", entry: convertEntry(draft.entry, draft.unit, token, priceUsd) } : draft;
    }
    case "max":
      return { ...draft, unit: "token", entry: baseUnitsToEntry(BigInt(action.token.amount), action.token.token.decimals) };
    case "clear":
      return { ...draft, entry: "" };
    case "reset":
      return EMPTY;
  }
}

/** The Send draft with its edits. `token` is the selected holding (the caller resolves `draft.mint`, defaulting it). */
export function useSendDraft(initial?: Partial<SendDraft>) {
  const [draft, dispatch] = useReducer(reduce, { ...EMPTY, ...initial });
  const actions = useMemo(
    () => ({
      setQuery: (text: string) => dispatch({ type: "query", text }),
      pick: (recipient: Counterparty) => dispatch({ type: "pick", recipient }),
      /** Back to the recipient step; the query and amount stay. */
      unpick: () => dispatch({ type: "pick", recipient: null }),
      setToken: (mint: SolanaAddress) => dispatch({ type: "token", mint }),
      press: (key: KeypadKey, token: SendToken) => dispatch({ type: "press", key, token }),
      type: (text: string, token: SendToken) => dispatch({ type: "type", text, token }),
      toggleUnit: (token: SendToken) => dispatch({ type: "toggle", token }),
      max: (token: SendToken) => dispatch({ type: "max", token }),
      clearEntry: () => dispatch({ type: "clear" }),
      reset: () => dispatch({ type: "reset" }),
    }),
    [],
  );
  return { draft, ...actions };
}

/** The draft plus its edits, as handed to each step. */
export type SendDraftControls = ReturnType<typeof useSendDraft>;

/** What the draft asks to send, in the token's base units (null while empty or zero). */
export function draftAmount(draft: Pick<SendDraft, "entry" | "unit">, token: SendToken): bigint | null {
  const base = entryToBaseUnits(draft.entry, draft.unit, token.token, token.priceUsd);
  return base && base > 0n ? base : null;
}

/** Whether the draft can be reviewed, and what its Continue button says. */
export function assessAmount(draft: Pick<SendDraft, "entry" | "unit">, token: SendToken) {
  const amount = draftAmount(draft, token);
  const insufficient = amount !== null && amount > BigInt(token.amount);
  return { amount, insufficient, ready: amount !== null && !insufficient, label: insufficient ? `Not enough ${token.token.symbol}` : "Review" };
}

/**
 * The POST /api/send body. A saved contact is paid by id when the chosen address is its one confirmed address (the
 * server pays exactly that); any other pick — a second address, an unconfirmed one, a stranger — goes by address.
 */
export function toSendRequest(recipient: Counterparty, contacts: Contact[], token: SendToken, amount: bigint, memo?: string): SendRequest {
  const contact = contacts.find((c) => c.id === recipient.contactId);
  const confirmed = contact?.addresses.filter((a) => a.allowlist === "active") ?? [];
  const byContact = contact && confirmed.length === 1 && confirmed[0]?.address === recipient.address;
  return {
    to: byContact ? { contactId: contact.id } : { address: recipient.address },
    mint: token.token.mint,
    amount: amount.toString(),
    ...(memo ? { memo } : {}),
  };
}

/** Base58 without spaces and long enough to be meant as an address: render it in mono. */
export const looksLikeAddress = (text: string) => /^[1-9A-HJ-NP-Za-km-z]{16,}$/.test(text.trim());

/** The address in four-character groups, for comparing a new address at a glance. */
export const groupAddress = (address: string) => address.match(/.{1,4}/g)?.join(" ") ?? address;

/** A contact's addresses that can still be paid, confirmed ones first. */
export const sendableAddresses = (contact: Contact): ContactAddress[] =>
  contact.addresses
    .filter((a) => a.allowlist !== "removed" && a.allowlist !== "pending_remove")
    .sort((a, b) => Number(b.allowlist === "active") - Number(a.allowlist === "active"));

export const contactRecipient = (contact: Contact, address: ContactAddress): Counterparty => ({ address: address.address, name: contact.name, contactId: contact.id });

/** The saved contact behind an address, if any. */
export function findContact(contacts: Contact[], address: string): Counterparty | null {
  for (const contact of contacts) {
    const hit = sendableAddresses(contact).find((a) => a.address === address);
    if (hit) return contactRecipient(contact, hit);
  }
  return null;
}

/** Whether the wallet has ever paid this address. */
export const hasPaid = (activity: ActivityItem[], address: string) =>
  activity.some((item) => item.type === "payment" && item.direction === "outgoing" && item.counterparty.address === address);

/** People recently paid, newest first, one row each; names come from today's contacts. */
export function recentRecipients(activity: ActivityItem[], contacts: Contact[], limit = 5): Counterparty[] {
  const seen = new Set<string>();
  const recents: Counterparty[] = [];
  for (const item of activity) {
    if (item.type !== "payment" || item.direction !== "outgoing" || seen.has(item.counterparty.address)) continue;
    seen.add(item.counterparty.address);
    recents.push(findContact(contacts, item.counterparty.address) ?? { ...item.counterparty, name: null, contactId: null });
    if (recents.length === limit) break;
  }
  return recents;
}

/** Contacts whose name, alias or address matches the query (all of them, A–Z, when it is empty). */
export function matchContacts(contacts: Contact[], query: string): Contact[] {
  const q = query.trim().toLowerCase();
  const payable = contacts.filter((c) => sendableAddresses(c).length > 0);
  const hits = q
    ? payable.filter((c) => c.name.toLowerCase().includes(q) || c.aliases.some((a) => a.toLowerCase().includes(q)) || c.addresses.some((a) => a.address.toLowerCase().startsWith(q)))
    : payable;
  return [...hits].sort((a, b) => a.name.localeCompare(b.name));
}
