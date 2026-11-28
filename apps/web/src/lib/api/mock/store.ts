/**
 * MOCK LAYER — in-browser "database", persisted to localStorage so the demo survives reloads.
 */
import { saveSession, sessionToken } from "../../session";
import type { ActivityItem, Allowance, Approval, Contact, Me, Rule, RuleRun, SessionToken } from "../types";
import { ADDR, SOL_PRICE, WALLET, ahead, durations, seedActivity, seedAllowance, seedApproval, seedContacts, seedRuleRuns, seedRules, seedSigners } from "./data";

/** One "Add to phone" code. The phone claims it; the mock extension then signs the new passkey in. */
export interface MockPairing {
  /** The code can be claimed until then. */
  expiresAt: string;
  /** How long after the claim the extension signs; null = never (holds on "waiting for your browser"). */
  signAfterMs: number | null;
  /** Set by the phone's claim. `sessionIssued` = the phone already received its session (it comes once). */
  claim: { token: string; at: number; sessionIssued: boolean } | null;
}

/**
 * One "I already have Lune" request, keyed by its code. The new device polls with `token`; an owner accepts it from
 * /link (`approvalId`, settled by the normal approval flow). `script` plays the owner for the dev switcher instead:
 * accept after `acceptAfterMs`, sign after a further `signAfterMs` (null = never).
 */
export interface MockJoin {
  token: string;
  label: string;
  publicKey: string;
  createdAt: string;
  expiresAt: string;
  rejected: boolean;
  /** Rejected by the new device itself (cancel), not by an owner. */
  cancelled?: boolean;
  approvalId: string | null;
  script: { acceptAfterMs: number; signAfterMs: number | null } | null;
  sessionIssued: boolean;
}

export interface MockDb {
  /** null = no wallet yet: `getMe` answers `unauthorized`, like the server for a visitor without a session. */
  me: Me | null;
  /** Display amounts; converted to base units at the API boundary. */
  balances: { tUSD: number; SOL: number };
  allowance: Allowance;
  contacts: Contact[];
  activity: ActivityItem[];
  approvals: Approval[];
  rules: Rule[];
  ruleRuns: RuleRun[];
  pairings: Record<string, MockPairing>;
  joins: Record<string, MockJoin>;
}

const KEY = "lune.mock.v5";
export const DEMO_PAIR_CODE = "LUNE-7Q4K";
export { ADDR, SOL_PRICE };

export function freshDb(onboarded = true): MockDb {
  return {
    me: onboarded ? { user: { id: "u_demo", displayName: "Stonechat", locale: "en" }, wallet: WALLET, signers: seedSigners() } : null,
    balances: { tUSD: 1342.18, SOL: 1.6234 },
    allowance: seedAllowance(),
    contacts: seedContacts(),
    activity: seedActivity(),
    approvals: [{ ...seedApproval("swap", "apv_swap"), expiresAt: ahead(3 * durations.DAY) }],
    rules: seedRules(),
    ruleRuns: seedRuleRuns(),
    pairings: {
      // Long-lived on purpose so the demo QR works all weekend; the dev switcher covers the expired state.
      [DEMO_PAIR_CODE]: { expiresAt: ahead(3 * durations.DAY), signAfterMs: 4000, claim: null },
    },
    joins: {},
  };
}

let db: MockDb | null = null;

export const uid = () => crypto.randomUUID();

/** The mock accepts any bearer token (one demo user); it only tells "signed in" from "signed out". */
export const mockSession = (): SessionToken => ({
  token: `mock_${uid().replaceAll("-", "")}`,
  session: { id: uid(), kind: "web", label: "iPhone", createdAt: new Date().toISOString(), lastUsedAt: null, expiresAt: null },
});

/** A seeded demo wallet starts signed in, so the demo opens on Home. Sign out clears it like a real session. */
function signInDemo(d: MockDb) {
  if (d.me && !sessionToken()) saveSession(mockSession());
}

export function getDb(): MockDb {
  if (db) return db;
  try {
    const raw = typeof window === "undefined" ? null : window.localStorage.getItem(KEY);
    if (raw) return (db = JSON.parse(raw) as MockDb);
  } catch {
    // unreadable — start over
  }
  db = freshDb();
  signInDemo(db);
  return db;
}

export function commit(mutate: (d: MockDb) => void): MockDb {
  const d = getDb();
  mutate(d);
  try {
    window.localStorage.setItem(KEY, JSON.stringify(d));
  } catch {
    // storage unavailable (private mode) — state stays in memory
  }
  return d;
}

export function replaceDb(next: MockDb) {
  db = next;
  commit(() => {});
  signInDemo(next);
}

export const delay = (ms: number) => new Promise((r) => setTimeout(r, ms));
