/**
 * MOCK LAYER — dev-only scenario presets for the scenario switcher.
 * Import ONLY from components/dev/dev-scenarios.tsx (loaded behind a NODE_ENV check), so it never ships.
 */
import { loadDemoConversation } from "../../agent/demo";
import { useChatStore } from "../../../stores/chat-store";
import { ADDR, ATTACK_ID, UNKNOWN_RECIPIENT_ID, ahead, durations, seedApproval } from "./data";
import { clearSession } from "../../session";
import { JOIN_TAB_KEY, writeTab, type StoredJoin } from "../../tab-storage";
import { seedJoin } from "./join";
import { DEMO_PAIR_CODE, commit, freshDb, replaceDb, type MockJoin } from "./store";

export const scenarioGroups = ["Start", "Approvals", "Safety", "Pairing", "Join", "Chat"] as const;

export interface Scenario {
  id: string;
  group: (typeof scenarioGroups)[number];
  label: string;
  /** Mutates the mock state and returns the URL to open. */
  run: () => string;
}

/** Seed data + empty chat. `onboarded: false` = a brand-new user. */
function reset(onboarded = true) {
  replaceDb(freshDb(onboarded));
  useChatStore.getState().clear();
  // A join request this tab was waiting on belongs to the old state.
  writeTab(JOIN_TAB_KEY, null);
}

export function resetDemo(): string {
  reset();
  return "/";
}

const withApproval = (variant: Parameters<typeof seedApproval>[0], id: string) => () => {
  commit((d) => {
    d.approvals = d.approvals.filter((a) => a.id !== id);
    d.approvals.unshift(seedApproval(variant, id));
  });
  return `/approve/${id}`;
};

/**
 * A fresh, claimable code. What happens after the phone's claim is the code's script: `signAfterMs` = when the mock
 * extension signs the passkey in (0 = at once), null = never (stays on "waiting for your browser").
 */
const withPairing = (code: string, signAfterMs: number | null, expiresInMs = 5 * durations.MIN) => () => {
  commit((d) => void (d.pairings[code] = { expiresAt: ahead(expiresInMs), signAfterMs, claim: null }));
  return `/pair/${code}`;
};

const JOIN_CODE = "K7QM2XD4";

/** The new device mid-request: a signed-out tab that already showed its code (resumes from sessionStorage). */
const joining = (patch: Partial<MockJoin>) => () => {
  reset(false);
  const join = seedJoin(JOIN_CODE, `mock_join_${crypto.randomUUID().replaceAll("-", "")}`, patch);
  writeTab<StoredJoin>(JOIN_TAB_KEY, {
    code: JOIN_CODE,
    url: `${window.location.origin}/link/${JOIN_CODE}`,
    joinToken: join.token,
    expiresAt: join.expiresAt,
    credentialId: "cGtfbW9ja19pcGhvbmU",
    passkey: { rpId: window.location.hostname, userId: "bW9jaw" },
  });
  return "/welcome";
};

/** The owner's side: a pending request to review at /link (signed in, or not yet). */
const reviewing = (signedIn: boolean) => () => {
  reset();
  if (!signedIn) clearSession();
  seedJoin(JOIN_CODE, `mock_join_${crypto.randomUUID().replaceAll("-", "")}`);
  return `/link/${JOIN_CODE}`;
};

export const scenarios: Scenario[] = [
  { id: "fresh", group: "Start", label: "Fresh user · onboarding", run: () => (reset(false), "/welcome") },
  { id: "home", group: "Start", label: "Home", run: () => (reset(), "/") },
  { id: "apv-swap", group: "Approvals", label: "Swap · explain before sign", run: withApproval("swap", "apv_swap") },
  { id: "apv-over", group: "Approvals", label: "Pay · exceeds allowance", run: withApproval("pay_over_limit", "apv_over") },
  { id: "apv-evil", group: "Approvals", label: "Pay · manipulated AI", run: withApproval("manipulated", "apv_evil") },
  { id: "apv-missing", group: "Approvals", label: "Approval · not found", run: () => "/approve/apv_missing" },
  // Fresh seed so both blocked items exist with current copy.
  { id: "blocked-server", group: "Safety", label: "Blocked by Lune · unknown recipient", run: () => (reset(), `/activity/${UNKNOWN_RECIPIENT_ID}`) },
  { id: "blocked-chain", group: "Safety", label: "Rejected on-chain · over daily limit", run: () => (reset(), `/activity/${ATTACK_ID}`) },
  { id: "lookalike", group: "Safety", label: "Add contact · lookalike warning", run: () => `/contacts/new?name=Nika%20(new)&address=${ADDR.nikaLookalike}` },
  { id: "pair-ready", group: "Pairing", label: "Pair · valid code", run: withPairing(DEMO_PAIR_CODE, 4000) },
  { id: "pair-wait", group: "Pairing", label: "Pair · waiting for browser", run: withPairing("LUNE-WAIT", null) },
  { id: "pair-done", group: "Pairing", label: "Pair · done", run: withPairing("LUNE-DONE", 0) },
  { id: "pair-expired", group: "Pairing", label: "Pair · expired", run: withPairing("LUNE-OLD1", 4000, -20 * durations.MIN) },
  { id: "pair-invalid", group: "Pairing", label: "Pair · invalid code", run: () => "/pair/NOPE-0000" },
  { id: "join-pending", group: "Join", label: "New device · showing its code", run: joining({}) },
  { id: "join-claimed", group: "Join", label: "New device · a wallet accepted", run: joining({ script: { acceptAfterMs: 0, signAfterMs: null } }) },
  { id: "join-done", group: "Join", label: "New device · approved, signs in", run: joining({ script: { acceptAfterMs: 0, signAfterMs: 0 } }) },
  { id: "join-rejected", group: "Join", label: "New device · rejected", run: joining({ rejected: true }) },
  { id: "join-expired", group: "Join", label: "New device · code expired", run: joining({ expiresAt: ahead(-durations.MIN) }) },
  { id: "link-review", group: "Join", label: "Owner · review a request", run: reviewing(true) },
  { id: "link-signin", group: "Join", label: "Owner · signed out, sign in first", run: reviewing(false) },
  { id: "chat", group: "Chat", label: "Ask Lune · every widget", run: () => (reset(), loadDemoConversation(), "/ask") },
];
