/**
 * MOCK LAYER — implements `ApiClient` against the in-browser store with the server's semantics (contract shapes and
 * error codes). Reached only through the dev scenario switcher (lib/source.ts).
 */
import type { PairingStatus } from "@lune/core/contracts";
import { sessionToken } from "../../session";
import type { ApiClient, PasskeyCreationOptions, PasskeyRequestOptions } from "../client";
import { ApiError } from "../errors";
import type { Contact, LookalikeCheck, Me } from "../types";
import { findLookalike } from "../../lookalike";
import { createOwnerApproval, settleApproval, walletOverview } from "./actions";
import { TOKENS, WALLET, ahead, durations, money, passkeySigner, seedSigners } from "./data";
import { commit, delay, getDb, mockSession, uid, type MockPairing } from "./store";
import { joinMock } from "./join";
import { walletFlowsMock } from "./wallet-flows";

const ACTIVITY_PAGE = 20;

const clone = <T>(v: T): T => structuredClone(v);
const find = <T extends { id: string }>(list: T[], id: string, what: string) => {
  const item = list.find((x) => x.id === id);
  if (!item) throw new ApiError("not_found", `${what} not found`);
  return item;
};

function lookalike(address: string): LookalikeCheck {
  const known = getDb().contacts.flatMap((c) => c.addresses.map((a) => ({ address: a.address, contact: { id: c.id, name: c.name } })));
  const exact = known.find((k) => k.address === address);
  const hit = exact ? null : findLookalike(address, known);
  const verdict = exact ? "known" : hit ? "lookalike" : "new";
  return {
    address: address as LookalikeCheck["address"],
    verdict,
    matches: exact ? [{ ...exact, sharedPrefix: address.length, sharedSuffix: address.length }] : hit ? [{ ...hit.match, sharedPrefix: hit.sharedPrefix, sharedSuffix: hit.sharedSuffix }] : [],
    warnings: hit
      ? [{ code: "lookalike_address", severity: "danger", message: `Looks like ${hit.match.contact?.name ?? "a saved address"} but isn't. Scammers send tiny payments from lookalike addresses so you copy the wrong one.` }]
      : [],
  };
}

/** Placeholder WebAuthn options: mock passkeys (lib/passkey.ts) never read them. */
const creationOptions = (displayName: string): PasskeyCreationOptions => ({
  challenge: "bW9jaw",
  rp: { name: "Lune" },
  user: { id: "bW9jaw", name: displayName, displayName },
  pubKeyCredParams: [{ type: "public-key", alg: -7 }],
});
const requestOptions = (): PasskeyRequestOptions => ({ challenge: "bW9jaw", allowCredentials: [] });

const PAIRED_LABEL = "iPhone (paired)";

/** A code the phone can still claim, like the server's: unknown, used or timed out → `expired`. */
function openCode(code: string) {
  const p = getDb().pairings[code];
  if (!p || p.claim || Date.parse(p.expiresAt) < Date.now()) throw new ApiError("expired", "This code has expired or was already used — show a new one");
  return p;
}

const claimStatusOf = (p: MockPairing): PairingStatus =>
  !p.claim ? "pending" : p.signAfterMs !== null && Date.now() >= p.claim.at + p.signAfterMs ? "completed" : "claimed";

export const mockApi: ApiClient = {
  ...walletFlowsMock,
  ...joinMock,
  async getMe() {
    await delay(100);
    const me = getDb().me;
    if (!me || !sessionToken()) throw new ApiError("unauthorized", "Sign in first");
    return clone(me);
  },
  async onboardingPasskeyOptions(displayName) {
    await delay(200);
    return { options: creationOptions(displayName), token: TOKENS.tUSD };
  },
  async onboard({ displayName, label, periodLimit }) {
    await delay(900);
    const signers = [passkeySigner(uid(), label, new Date().toISOString()), ...seedSigners().filter((s) => s.kind === "ai_agent")];
    const me: Me = { user: { id: uid(), displayName, locale: "en" }, wallet: WALLET, signers };
    const { allowance } = commit((d) => void (d.me = me));
    // Like the server: the wallet exists now; the AI's first allowance waits for the owner's signature.
    const approval = createOwnerApproval(
      { kind: "update_allowance", token: allowance.token, previousPeriodLimit: null, periodLimit: periodLimit ?? money(allowance.token, 50).amount, periodSeconds: 86_400 },
      "Switch Lune's AI on with its first daily allowance.",
    );
    return { session: mockSession(), me: clone(me), approval: clone(approval) };
  },
  async loginPasskeyOptions() {
    await delay(200);
    return requestOptions();
  },
  async revokeSession() {
    await delay(150);
  },
  async login() {
    await delay(500);
    if (!getDb().me) throw new ApiError("unauthorized", "This passkey is not known here");
    return mockSession();
  },
  async getWallet() {
    await delay(250);
    return clone(walletOverview());
  },
  async getAllowance() {
    await delay(150);
    return clone(getDb().allowance);
  },
  async requestAllowanceUpdate({ periodLimit }) {
    await delay(300);
    const current = getDb().allowance;
    const payload = { kind: "update_allowance" as const, token: current.token, previousPeriodLimit: current.periodLimit, periodLimit, periodSeconds: 86_400 };
    return clone(createOwnerApproval(payload, "You changed the AI allowance."));
  },
  async listActivity(cursor) {
    await delay(250);
    const start = cursor ? Number(cursor) : 0;
    const items = getDb().activity.slice(start, start + ACTIVITY_PAGE);
    const next = start + ACTIVITY_PAGE;
    return { items: clone(items), nextCursor: next < getDb().activity.length ? String(next) : null };
  },
  async getActivity(id) {
    await delay(150);
    return clone(find(getDb().activity, id, "Activity"));
  },
  async listContacts() {
    await delay(200);
    return clone(getDb().contacts);
  },
  async checkLookalike(address) {
    await delay(250);
    return lookalike(address);
  },
  async saveContact({ name, address, sourceUrl }) {
    await delay(400);
    const approval = createOwnerApproval(
      { kind: "add_contact_address", contactName: name, address, sourceUrl: sourceUrl ?? null },
      "Saving a contact lets Lune pay it within the daily limit. The AI can never add one.",
    );
    // Like the server: listed at once as `pending_add`, under the approval's id; settling it (actions.ts) makes it active.
    const check = lookalike(address);
    const now = new Date().toISOString();
    const contact: Contact = {
      id: approval.id,
      kind: "person" as const,
      name,
      aliases: [],
      notes: null,
      createdAt: now,
      addresses: [{ id: uid(), network: "devnet" as const, address, label: null, source: "manual" as const, sourceUrl: sourceUrl ?? null, allowlist: "pending_add", createdAt: now }],
    };
    commit((d) => void d.contacts.unshift(contact));
    return { contact: clone(contact), approval: clone(approval), lookalike: check };
  },
  async listApprovals(status) {
    await delay(200);
    const now = Date.now();
    commit((d) => d.approvals.forEach((a) => a.status === "pending" && Date.parse(a.expiresAt) < now && (a.status = "expired")));
    return clone(getDb().approvals.filter((a) => !status || a.status === status));
  },
  async getApproval(id) {
    await delay(200);
    const a = find(getDb().approvals, id, "Approval");
    if (a.status === "pending" && Date.parse(a.expiresAt) < Date.now()) commit(() => void (a.status = "expired"));
    return clone(a);
  },
  async prepareApproval(id) {
    await delay(250);
    const a = find(getDb().approvals, id, "Approval");
    if (a.status !== "pending") throw new ApiError(a.status === "expired" ? "expired" : "conflict", `Already ${a.status}`);
    return { type: "passkey", id: uid(), options: requestOptions(), expiresAt: ahead(durations.MIN) };
  },
  async submitApproval(id) {
    await delay(900);
    const a = find(getDb().approvals, id, "Approval");
    if (a.status !== "pending") throw new ApiError("conflict", `Already ${a.status}`);
    settleApproval(a);
    return clone(a);
  },
  async rejectApproval(id) {
    await delay(350);
    const a = find(getDb().approvals, id, "Approval");
    if (a.status !== "pending") throw new ApiError("conflict", `Already ${a.status}`);
    commit((d) => {
      Object.assign(a, { status: "rejected", decidedAt: new Date().toISOString() });
      // A rejected save drops the contact it was waiting to add.
      if (a.payload.kind === "add_contact_address") d.contacts = d.contacts.filter((c) => c.id !== a.id);
    });
    return clone(a);
  },
  async listRules() {
    await delay(200);
    return clone(getDb().rules);
  },
  async listRuleRuns() {
    await delay(150);
    return clone(getDb().ruleRuns);
  },
  async setRuleStatus(id, action) {
    await delay(400);
    const rule = find(getDb().rules, id, "Rule");
    commit(() => Object.assign(rule, action === "pause" ? { status: "paused", nextRunAt: null } : { status: "active", nextRunAt: ahead(12 * durations.HOUR) }));
    return clone(rule);
  },
  async getPairingClaim(code) {
    await delay(250);
    const p = openCode(code);
    return { displayName: getDb().me?.user.displayName ?? "Stonechat", browser: "Arc extension", expiresAt: p.expiresAt, options: creationOptions("iPhone") };
  },
  async claimPairing({ code }) {
    await delay(600);
    openCode(code);
    const claimToken = `mock_claim_${uid().replaceAll("-", "")}`;
    commit((d) => void (d.pairings[code].claim = { token: claimToken, at: Date.now(), sessionIssued: false }));
    return { claimToken, status: "claimed" };
  },
  async getPairingClaimStatus(claimToken) {
    await delay(250);
    const p = Object.values(getDb().pairings).find((x) => x.claim?.token === claimToken);
    if (!p?.claim) throw new ApiError("not_found", "No such pairing");
    const status = claimStatusOf(p);
    if (status !== "completed" || p.claim.sessionIssued) return { status, session: null };
    const claim = p.claim;
    commit((d) => {
      claim.sessionIssued = true;
      if (d.me && !d.me.signers.some((s) => s.label === PAIRED_LABEL)) d.me.signers.push(passkeySigner(uid(), PAIRED_LABEL, new Date().toISOString()));
    });
    return { status, session: mockSession() };
  },
};
