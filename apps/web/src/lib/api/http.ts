/**
 * The real `ApiClient`: same-origin fetch to the routes in src/app/api/** (shapes from `@lune/core/contracts`).
 * Sends the bearer session from lib/session.ts; failures become `ApiError` with the server's code.
 */
import { apiErrorSchema, timezoneHeader } from "@lune/core/contracts";
import { authHeaders, sessionToken } from "../session";
import type { JoinPasskeyOptions } from "@lune/core/contracts";
import type { ApiClient, PasskeyRequestOptions } from "./client";
import { ApiError, type ApiErrorCode } from "./errors";

const STATUS_CODES: Record<number, ApiErrorCode> = { 401: "unauthorized", 403: "forbidden", 404: "not_found", 409: "conflict", 410: "expired", 429: "rate_limited" };

/** `signedIn` routes need the bearer session: without one the answer is `unauthorized`, so don't ask. */
async function request<T>(method: "GET" | "POST" | "PUT" | "DELETE", path: string, body?: unknown, signedIn = true): Promise<T> {
  if (signedIn && !sessionToken()) throw new ApiError("unauthorized", "Sign in first");
  let response: Response;
  try {
    response = await fetch(`/api${path}`, {
      method,
      headers: { ...authHeaders(), ...timezoneHeader(), ...(body === undefined ? {} : { "Content-Type": "application/json" }) },
      body: body === undefined ? undefined : JSON.stringify(body),
    });
  } catch {
    throw new ApiError("internal", "Can't reach Lune. Check your connection.");
  }
  const payload: unknown = await response.json().catch(() => null);
  // Trusted boundary: our own routes, typed by the shared contracts.
  if (response.ok) return payload as T;
  const error = apiErrorSchema.safeParse(payload);
  throw new ApiError(error.data?.error.code ?? STATUS_CODES[response.status] ?? "internal", error.data?.error.message ?? `Request failed (${response.status})`);
}

const get = <T>(path: string) => request<T>("GET", path);
const post = <T>(path: string, body: unknown = {}) => request<T>("POST", path, body);
const q = encodeURIComponent;
/** Routes for visitors without a session: onboarding, passkey login, the new device's side of pairing and joining. */
const open = {
  get: <T>(path: string) => request<T>("GET", path, undefined, false),
  post: <T>(path: string, body: unknown = {}) => request<T>("POST", path, body, false),
};

export const httpApi: ApiClient = {
  getMe: () => get("/me"),
  revokeSession: (id) => request("DELETE", `/sessions/${q(id)}`),
  onboardingPasskeyOptions: (displayName) => open.post("/onboarding/passkey-options", { displayName }),
  onboard: (input) => open.post("/onboarding", input),
  loginPasskeyOptions: async () => (await open.post<{ options: PasskeyRequestOptions }>("/auth/passkey/options")).options,
  login: (assertion) => open.post("/auth/passkey", { assertion }),

  getWallet: () => get("/wallet"),
  getAllowance: () => get("/allowance"),
  requestAllowanceUpdate: (input) => request("PUT", "/allowance", input),
  listActivity: (cursor) => get(`/activity${cursor ? `?cursor=${q(cursor)}` : ""}`),
  getActivity: (id) => get(`/activity/${q(id)}`),
  listRules: () => get("/rules"),
  listRuleRuns: () => get("/rules/runs"),
  setRuleStatus: (id, action) => post(`/rules/${q(id)}/${action}`),

  listContacts: () => get("/contacts"),
  checkLookalike: (address) => post("/contacts/check", { address }),
  saveContact: (input) => post("/contacts", input),

  createSend: (input) => post("/send", input),
  listSwapTokens: () => get("/swap/tokens"),
  quoteSwap: (input) => post("/swap/quote", input),
  createSwap: (input) => post("/swap", input),
  getTokenHistory: (mint, range) => get(`/market/${q(mint)}/history?range=${range}`),

  listApprovals: (status) => get(`/approvals${status ? `?status=${status}` : ""}`),
  getApproval: (id) => get(`/approvals/${q(id)}`),
  prepareApproval: (id, signer) => post(`/approvals/${q(id)}/prepare`, { signer }),
  submitApproval: (id, signature) => post(`/approvals/${q(id)}/submit`, { signature }),
  rejectApproval: (id) => post(`/approvals/${q(id)}/reject`),

  getPairingClaim: (code) => open.get(`/pairing/claim?code=${q(code)}`),
  claimPairing: (input) => open.post("/pairing/claim", input),
  getPairingClaimStatus: (claimToken) => open.get(`/pairing/claim/status?claimToken=${q(claimToken)}`),

  joinPasskeyOptions: async () => (await open.post<JoinPasskeyOptions>("/join/passkey-options")).options,
  createJoin: (input) => open.post("/join", input),
  getJoinStatus: (joinToken) => open.get(`/join/status?joinToken=${q(joinToken)}`),
  cancelJoin: (joinToken) => open.post("/join/cancel", { joinToken }),
  getJoin: (code) => get(`/join/${q(code)}`),
  acceptJoin: (code, signer) => post(`/join/${q(code)}/accept`, { signer }),
  rejectJoin: (code) => post(`/join/${q(code)}/reject`),
};
