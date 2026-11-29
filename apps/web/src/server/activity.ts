/**
 * The activity feed: what the chain says happened to the wallet's main token — payments, swaps, runs of automation
 * rules — plus what the AI tried and was stopped from doing. What only touched another token (a send of tSOL, a swap
 * of it for tBTC, an attempt on it) is not in that history and comes from our own record of it; another token coming in from outside
 * is not shown. A blocked attempt is logged as an `ai.blocked` event — by the server when it refuses to send
 * (recipient is not a saved contact), or next to the failed transaction when the on-chain cap refused it.
 */
import { createHash } from "node:crypto";
import { baseUnitsSchema, solanaAddressSchema, solanaSignatureSchema, timestampSchema, type ActivityItem, type ActivityPage, type Counterparty, type Money } from "@lune/core/contracts";
import { explorerUrl, getHistory, toAddress, type HistoryItem } from "@lune/core/solana";
import type { SolanaSignature } from "@lune/core/types";
import { automationRules, automationRuns, contactAddresses, contacts, db, events, tokens, transactions, walletSigners } from "@lune/db";
import { and, eq, gte, inArray, isNotNull, lt, ne, or, sql } from "drizzle-orm";
import { z } from "zod";
import { ApiFailure, iso } from "./http";
import { chain, defaultToken, loadWallet, toToken } from "./wallet";

const PAGE_SIZE = 15;
const BLOCKED_EVENT = "ai.blocked";

/** Payload of an `ai.blocked` event. `signature` is set when a transaction was sent and the chain refused it. */
const blockedAttemptSchema = z.object({
  reason: z.enum(["destination_not_allowed", "limit_exceeded", "other"]),
  blockedBy: z.enum(["chain", "server"]),
  mint: solanaAddressSchema.nullable(),
  amount: baseUnitsSchema.nullable(),
  to: solanaAddressSchema.nullable(),
  signature: solanaSignatureSchema.nullable(),
  errorMessage: z.string().nullable(),
  /** The request that led here looked like a prompt injection. */
  injectionSuspected: z.boolean(),
});
export type BlockedAttempt = z.infer<typeof blockedAttemptSchema>;

export async function logBlocked(userId: string, attempt: BlockedAttempt): Promise<void> {
  await db.insert(events).values({ userId, type: BLOCKED_EVENT, payload: attempt });
}

/** Where the next page starts: the last chain transaction of this one. */
const cursorSchema = z.object({ signature: solanaSignatureSchema, at: timestampSchema });
const encodeCursor = (cursor: z.infer<typeof cursorSchema>) => Buffer.from(JSON.stringify(cursor)).toString("base64url");
function decodeCursor(cursor: string) {
  try {
    return cursorSchema.parse(JSON.parse(Buffer.from(cursor, "base64url").toString()));
  } catch {
    throw new ApiFailure("invalid_request", "Unknown cursor");
  }
}

/** Feed items need a UUID; chain transactions and events get a stable one derived from what identifies them. */
export function stableId(key: string): string {
  const hex = createHash("sha256").update(key).digest("hex");
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-4${hex.slice(13, 16)}-8${hex.slice(17, 20)}-${hex.slice(20, 32)}`;
}

export async function readActivity(userId: string, cursor?: string, limit = PAGE_SIZE): Promise<ActivityPage> {
  const wallet = await loadWallet(userId);
  const token = await defaultToken();
  const after = cursor ? decodeCursor(cursor) : null;
  const history = await getHistory(chain(), wallet.vaultAddress, token.mint, { limit, before: after?.signature });
  // A full page means older transactions may follow: this page then ends at its last one.
  const last = history.length === limit ? history.at(-1) : undefined;
  const until = last ? { signature: last.signature, at: (last.at ?? new Date()).toISOString() } : null;
  const signatures = history.map((item) => item.signature);

  const [known, recorded, aiKeys, saved, logged, elsewhere] = await Promise.all([
    db.select().from(tokens),
    signatures.length
      ? db
          .select({ sent: transactions, rule: { id: automationRules.id, name: automationRules.name }, summary: automationRuns.summary })
          .from(transactions)
          .leftJoin(automationRuns, eq(automationRuns.transactionId, transactions.id))
          .leftJoin(automationRules, eq(automationRules.id, automationRuns.ruleId))
          .where(and(eq(transactions.walletId, wallet.id), inArray(transactions.signature, signatures)))
      : [],
    db.select({ publicKey: walletSigners.publicKey }).from(walletSigners).where(and(eq(walletSigners.walletId, wallet.id), eq(walletSigners.kind, "ai_agent"))),
    db
      .select({ address: contactAddresses.address, name: contacts.name, contactId: contacts.id })
      .from(contactAddresses)
      .innerJoin(contacts, eq(contactAddresses.contactId, contacts.id))
      .where(and(eq(contactAddresses.userId, userId), inArray(contactAddresses.state, ["active", "pending_remove"]))),
    db
      .select()
      .from(events)
      .where(
        and(
          eq(events.userId, userId),
          eq(events.type, BLOCKED_EVENT),
          or(
            // Attempts the chain refused belong to a transaction of this page; attempts that were never sent, or were on another token, to its time span.
            signatures.length ? inArray(sql`${events.payload}->>'signature'`, signatures) : undefined,
            and(
              sql`(${events.payload}->>'signature' is null or ${events.payload}->>'mint' <> ${token.mint})`,
              after ? lt(events.createdAt, after.at) : undefined,
              until ? gte(events.createdAt, until.at) : undefined,
            ),
          ),
        ),
      ),
    // Sends of another token and swaps of one for another, in this page's time span: the dollar account's history never saw them.
    db
      .select()
      .from(transactions)
      .where(
        and(
          eq(transactions.walletId, wallet.id),
          ne(transactions.tokenId, token.id),
          or(eq(transactions.kind, "transfer"), and(eq(transactions.kind, "swap"), ne(transactions.boughtTokenId, token.id))),
          // Only what the chain has settled: a transaction still on its way is not yet something that happened.
          inArray(transactions.status, ["confirmed", "finalized", "failed"]),
          isNotNull(transactions.signature),
          after ? lt(transactions.createdAt, after.at) : undefined,
          until ? gte(transactions.createdAt, until.at) : undefined,
        ),
      ),
  ]);

  const attempts = logged.flatMap((event) => {
    const attempt = blockedAttemptSchema.safeParse(event.payload);
    return attempt.success ? [{ ...attempt.data, eventId: event.id, at: iso(event.createdAt) }] : [];
  });
  const bank = toAddress(chain().feePayer.publicKey);
  const counterparty = (address: string | null): Counterparty | null => {
    const parsed = solanaAddressSchema.safeParse(address);
    if (!parsed.success) return null;
    const contact = saved.find((entry) => entry.address === parsed.data);
    return { address: parsed.data, name: contact?.name ?? null, contactId: contact?.contactId ?? null };
  };
  const money = (mint: string | null, amount: string | null): Money | null => {
    const row = known.find((entry) => entry.mint === mint);
    return row && amount !== null ? { token: toToken(row), amount } : null;
  };
  const recordedMoney = (tokenId: string | null | undefined, amount: bigint | null | undefined): Money | null => {
    const row = known.find((entry) => entry.id === tokenId);
    return row && amount != null ? { token: toToken(row), amount: amount.toString() } : null;
  };
  const blocked = (attempt: Omit<BlockedAttempt, "signature"> | undefined, base: Pick<ActivityItem, "id" | "at" | "signature" | "explorerUrl">, chainFailure?: HistoryItem["failure"]): ActivityItem => ({
    ...base,
    type: "blocked",
    status: "failed",
    signer: "ai_agent",
    amount: money(attempt?.mint ?? null, attempt?.amount ?? null),
    counterparty: counterparty(attempt?.to ?? null),
    reason: chainFailure?.reason ?? attempt?.reason ?? "other",
    blockedBy: chainFailure ? "chain" : (attempt?.blockedBy ?? "server"),
    errorMessage: chainFailure?.message ?? attempt?.errorMessage ?? null,
    injectionSuspected: attempt?.injectionSuspected ?? false,
  });

  const fromChain = history.flatMap((item): ActivityItem[] => {
    const found = recorded.find((row) => row.sent.signature === item.signature);
    const record = found?.sent;
    const byAi = item.signers.some((signer) => aiKeys.some((key) => key.publicKey === signer));
    const base = { id: stableId(item.signature), at: (item.at ?? new Date()).toISOString(), signature: item.signature, explorerUrl: explorerUrl("tx", item.signature, wallet.network) };
    if (item.failure && byAi) return [blocked(attempts.find((attempt) => attempt.signature === item.signature), base, item.failure)];

    // A refused transaction changes no balance: what it tried to do is only in our own record of it.
    const amount = item.failure ? (record?.amount ?? 0n) : item.delta < 0n ? -item.delta : item.delta;
    const other = counterparty(item.counterparty ?? record?.counterpartyAddress ?? null);
    if (amount === 0n || !other) return [];
    const incoming = !item.failure && item.delta > 0n;
    const settled = {
      ...base,
      status: item.failure ? ("failed" as const) : ("confirmed" as const),
      // Our own record knows who signed; a transfer we did not send was signed by whoever sent it.
      signer: byAi ? ("ai_agent" as const) : (record?.signer ?? (!incoming ? ("owner" as const) : other.address === bank ? ("server" as const) : ("external" as const))),
    };
    const dollars: Money = { token: toToken(token), amount: amount.toString() };
    // A swap is on record with both of its sides; the chain history above only saw the dollar one.
    const sold = recordedMoney(record?.tokenId, record?.amount);
    const bought = recordedMoney(record?.boughtTokenId, record?.boughtAmount);
    const swap = record?.kind === "swap" && sold && bought ? { sold, bought } : null;
    if (found?.rule && found.summary !== null) {
      const changes = swap
        ? [
            { token: swap.sold.token, delta: `-${swap.sold.amount}` },
            { token: swap.bought.token, delta: swap.bought.amount },
          ]
        : [{ token: dollars.token, delta: incoming ? dollars.amount : `-${dollars.amount}` }];
      return [{ ...settled, type: "rule_run", rule: found.rule, summary: found.summary, changes }];
    }
    if (swap) return [{ ...settled, type: "swap", ...swap }];
    return [{ ...settled, type: "payment", direction: incoming ? "incoming" : "outgoing", amount: dollars, counterparty: other, memo: record?.memo ?? null }];
  });
  const link = (signature: SolanaSignature) => ({ id: stableId(signature), signature, explorerUrl: explorerUrl("tx", signature, wallet.network) });
  const notInHistory = attempts
    .filter((attempt) => !attempt.signature || !signatures.includes(attempt.signature))
    .map((attempt) => blocked(attempt, { at: attempt.at, ...(attempt.signature ? link(attempt.signature) : { id: stableId(`event:${attempt.eventId}`), signature: null, explorerUrl: null }) }));
  const otherTokens = elsewhere.flatMap((sent): ActivityItem[] => {
    const amount = recordedMoney(sent.tokenId, sent.amount);
    const bought = recordedMoney(sent.boughtTokenId, sent.boughtAmount);
    const to = counterparty(sent.counterpartyAddress);
    // What the AI key sent and the chain refused is in the feed already, as a blocked attempt.
    if (!sent.signature || !amount || !to || (sent.status === "failed" && sent.signer === "ai_agent")) return [];
    const base = { ...link(sent.signature), at: iso(sent.confirmedAt ?? sent.createdAt), status: sent.status === "failed" ? ("failed" as const) : ("confirmed" as const), signer: sent.signer };
    if (sent.kind === "swap") return bought ? [{ ...base, type: "swap", sold: amount, bought }] : [];
    return [{ ...base, type: "payment", direction: "outgoing", amount, counterparty: to, memo: sent.memo }];
  });

  return { items: [...fromChain, ...notInHistory, ...otherTokens].sort((a, b) => b.at.localeCompare(a.at)), nextCursor: until ? encodeCursor(until) : null };
}

/** GET /api/activity/:id. Feed ids are derived, not stored, so the item is found by walking the feed — recent pages only. */
export async function readActivityItem(userId: string, id: string): Promise<ActivityItem> {
  let cursor: string | undefined;
  for (let page = 0; page < 4; page++) {
    const { items, nextCursor } = await readActivity(userId, cursor);
    const item = items.find((entry) => entry.id === id);
    if (item) return item;
    if (!nextCursor) break;
    cursor = nextCursor;
  }
  throw new ApiFailure("not_found", "No such activity");
}
