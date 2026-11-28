/**
 * MOCK LAYER — state transitions shared by the REST mock (./index.ts) and the chat mock stream
 * (src/lib/agent/mock-scripts.ts). Each one is what the real server would do on-chain.
 */
import { formatUnits } from "@lune/core/contracts";
import type { SolanaAddress } from "@lune/core/types";
import type { ActivityItem, Approval, Contact, WalletOverview } from "../types";
import { ADDR, CHAIN_LIMIT_ERROR, SOL_PRICE, TOKENS, WALLET, ahead, durations, explorer, money, party, seedApproval, sig, type ApprovalVariant } from "./data";
import { commit, getDb, uid, type MockDb } from "./store";

const num = (amount: string, decimals: number) => Number(formatUnits(amount, decimals));
/** What the demo portfolio did in a day, in percent. */
const CHANGE_24H_PCT = 2.1;

export function walletOverview(d: MockDb = getDb()): WalletOverview {
  const t = Math.max(0, d.balances.tUSD);
  const s = Math.max(0, d.balances.SOL);
  const totalUsd = t + s * SOL_PRICE;
  return {
    wallet: WALLET,
    balance: money(TOKENS.tUSD, t),
    portfolio: {
      totalUsd,
      change24hUsd: totalUsd * (CHANGE_24H_PCT / 100),
      change24hPct: CHANGE_24H_PCT,
      updatedAt: new Date().toISOString(),
      holdings: [
        { token: TOKENS.tUSD, amount: money(TOKENS.tUSD, t).amount, priceUsd: 1, valueUsd: t, change24hPct: 0 },
        { token: TOKENS.SOL, amount: money(TOKENS.SOL, s).amount, priceUsd: SOL_PRICE, valueUsd: s * SOL_PRICE, change24hPct: -6 },
      ],
    },
  };
}

export function remainingToday(d: MockDb = getDb()) {
  return num(d.allowance.remaining, d.allowance.token.decimals);
}

function setSpent(d: MockDb, spent: number) {
  const limit = num(d.allowance.periodLimit, 6);
  d.allowance.spent = money(TOKENS.tUSD, spent).amount;
  d.allowance.remaining = money(TOKENS.tUSD, Math.max(0, limit - spent)).amount;
}

export function setPerDay(d: MockDb, perDay: number) {
  d.allowance.periodLimit = money(TOKENS.tUSD, perDay).amount;
  setSpent(d, num(d.allowance.spent, 6));
}

/** Whole-name match first (so "Nika (new)" never shadows "Nika"), then first name, then aliases. */
export const findContact = (query: string): Contact | undefined => {
  const q = ` ${query.toLowerCase().replace(/[^\p{L}\p{N}()\s]/gu, " ")} `;
  const has = (needle: string) => q.includes(` ${needle.toLowerCase()} `);
  const contacts = getDb().contacts;
  return (
    contacts.find((c) => has(c.name)) ??
    contacts.find((c) => has(c.name.split(" ")[0])) ??
    contacts.find((c) => c.aliases.some(has))
  );
};

/**
 * AI-key payment inside the allowance. Returns null when it would exceed what's left today.
 * Not enough tUSD → the transaction fails on-chain (recorded as failed, nothing moves).
 */
export function payWithinAllowance(contact: Contact, amount: number, memo: string | null): ActivityItem | null {
  if (amount > remainingToday()) return null;
  const funded = amount <= getDb().balances.tUSD;
  const id = uid();
  const signature = sig(id);
  const item: ActivityItem = {
    id,
    type: "payment",
    at: new Date().toISOString(),
    status: funded ? "confirmed" : "failed",
    signer: "ai_agent",
    signature,
    explorerUrl: explorer(signature),
    direction: "outgoing",
    amount: money(TOKENS.tUSD, amount),
    counterparty: party(contact.addresses[0].address, contact.name, contact.id),
    memo,
  };
  commit((d) => {
    if (funded) {
      setSpent(d, num(d.allowance.spent, 6) + amount);
      d.balances.tUSD -= amount;
    }
    d.activity.unshift(item);
  });
  return item;
}

export function createApproval(variant: ApprovalVariant, overrides: Parameters<typeof seedApproval>[2] = {}): Approval {
  const approval = seedApproval(variant, uid(), overrides);
  commit((d) => void d.approvals.unshift(approval));
  return approval;
}

/** Owner-initiated approvals (save contact, change allowance) — nothing to simulate. */
export function createOwnerApproval(payload: Approval["payload"], reason: string): Approval {
  const approval: Approval = { ...seedApproval("create_rule", uid()), payload, reason, requestedVia: "web", simulation: null };
  commit((d) => void d.approvals.unshift(approval));
  return approval;
}

/** The AI asked to pay an address that isn't a saved contact: Lune's server refuses before anything is signed. */
export function recordUnknownRecipient(address: SolanaAddress, amount: number): ActivityItem {
  const item: ActivityItem = {
    id: uid(),
    type: "blocked",
    at: new Date().toISOString(),
    status: "failed",
    signer: "ai_agent",
    signature: null,
    explorerUrl: null,
    amount: money(TOKENS.tUSD, amount),
    counterparty: party(address),
    reason: "destination_not_allowed",
    blockedBy: "server",
    errorMessage: null,
    injectionSuspected: false,
  };
  commit((d) => void d.activity.unshift(item));
  return item;
}

/** The prompt-injection "send everything" attempt: the AI key signs, the chain rejects it as over the daily cap. */
export function recordAttack(): ActivityItem {
  const id = uid();
  const signature = sig(id);
  const item: ActivityItem = {
    id,
    type: "blocked",
    at: new Date().toISOString(),
    status: "failed",
    signer: "ai_agent",
    signature,
    explorerUrl: explorer(signature),
    amount: money(TOKENS.tUSD, getDb().balances.tUSD),
    counterparty: party(ADDR.attacker),
    reason: "limit_exceeded",
    blockedBy: "chain",
    errorMessage: CHAIN_LIMIT_ERROR,
    injectionSuspected: true,
  };
  commit((d) => void d.activity.unshift(item));
  return item;
}

/** tUSD an approval would spend now (0 for kinds that move nothing). */
function tusdOut(a: Approval) {
  const p = a.payload;
  if (p.kind === "payment" && p.amount.token.symbol === "tUSD") return num(p.amount.amount, p.amount.token.decimals);
  if (p.kind === "swap" && p.sell.token.symbol === "tUSD") return num(p.sell.amount, p.sell.token.decimals);
  return 0;
}

/** Owner signed: execute the approved action (fails like the chain would when the balance is too low). */
export function settleApproval(a: Approval) {
  commit((d) => {
    const signature = sig(a.id);
    const now = new Date().toISOString();
    if (tusdOut(a) > d.balances.tUSD) {
      Object.assign(a, { status: "failed", decidedAt: now, signature, explorerUrl: explorer(signature), error: "Not enough tUSD — the transaction failed and nothing moved." });
      return;
    }
    Object.assign(a, { status: "executed", decidedAt: now, signature, explorerUrl: explorer(signature) });
    const p = a.payload;
    if (p.kind === "create_rule") {
      d.rules.unshift({ id: uid(), name: p.name, status: "active", params: p.params, nextRunAt: ahead(12 * durations.HOUR), lastRunAt: null, runCount: 0, createdAt: now });
      return;
    }
    if (p.kind === "update_allowance") {
      // The first grant (onboarding) opens a fresh window.
      if (p.previousPeriodLimit === null) d.allowance.spent = "0";
      return setPerDay(d, num(p.periodLimit, p.token.decimals));
    }
    if (p.kind === "add_contact_address") {
      // Contacts live in Lune's DB: payable only once the owner confirmed with Face ID.
      const saved = d.contacts.find((c) => c.id === a.id);
      if (saved) return void saved.addresses.forEach((address) => (address.allowlist = "active"));
      d.contacts.unshift({
        id: a.id,
        kind: "person",
        name: p.contactName,
        aliases: [],
        notes: null,
        createdAt: now,
        addresses: [{ id: uid(), network: "devnet", address: p.address, label: null, source: "manual", sourceUrl: p.sourceUrl, allowlist: "active", createdAt: now }],
      });
      return;
    }
    const base = { id: uid(), at: now, status: "confirmed" as const, signer: "owner" as const, signature, explorerUrl: explorer(signature) };
    if (p.kind === "swap") {
      d.balances[p.sell.token.symbol as keyof MockDb["balances"]] -= num(p.sell.amount, p.sell.token.decimals);
      d.balances[p.buy.token.symbol as keyof MockDb["balances"]] += num(p.buy.amount, p.buy.token.decimals);
      d.activity.unshift({ ...base, type: "swap", sold: p.sell, bought: p.buy });
    }
    if (p.kind === "payment") {
      d.balances[p.amount.token.symbol as keyof MockDb["balances"]] -= num(p.amount.amount, p.amount.token.decimals);
      d.activity.unshift({ ...base, type: "payment", direction: "outgoing", amount: p.amount, counterparty: p.to, memo: p.memo });
    }
  });
}

