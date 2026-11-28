/**
 * `LuneApi` over `${APP_URL}/api`. Responses are validated against the @lune/core/contracts schemas. The server sends
 * no CORS headers: this only runs in the background and extension pages (host permission), never in content scripts.
 */
import {
  activityPageSchema,
  allowanceSchema,
  apiErrorSchema,
  approvalSchema,
  contactSchema,
  deviceChallengeSchema,
  joinAcceptedSchema,
  joinCreatedSchema,
  joinSchema,
  joinStatusSchema,
  lookalikeCheckSchema,
  onboardingResponseSchema,
  ownerSignRequestSchema,
  pairingCreatedSchema,
  pairingSchema,
  ruleSchema,
  saveContactResponseSchema,
  sessionTokenSchema,
  suggestNameResponseSchema,
  swapQuoteSchema,
  swapTokenSchema,
  timezoneHeader,
  tokenHistorySchema,
  walletOverviewSchema,
  type ApiError,
  type DeviceChallenge,
  type DeviceLoginRequest,
  type SessionToken,
} from '@lune/core/contracts';
import { z } from 'zod';
import { APP_URL } from '@/lib/env';
import { getAuth } from './auth';
import type { LuneApi } from './client';

const BASE = `${APP_URL.replace(/\/$/, '')}/api`;
/** No Realtime yet: open pages refetch on this beat (the background also polls on an alarm). */
const POLL_MS = 5_000;

export class ApiRequestError extends Error {
  constructor(
    readonly status: number,
    readonly code: ApiError['error']['code'],
    message: string,
  ) {
    super(message);
  }
}

type Method = 'GET' | 'POST' | 'PUT' | 'DELETE';

async function call(method: Method, path: string, body: unknown, token: string | null): Promise<Response> {
  const headers = timezoneHeader();
  if (token) headers.Authorization = `Bearer ${token}`;
  if (body !== undefined) headers['Content-Type'] = 'application/json';
  return fetch(`${BASE}${path}`, { method, headers, body: body === undefined ? undefined : JSON.stringify(body) });
}

/** Validates a response, or throws the server's `ApiError` (non-JSON failures, e.g. a crashed dev server, included). */
async function read<Schema extends z.ZodType>(response: Response, schema: Schema): Promise<z.output<Schema>> {
  const payload: unknown = response.status === 204 ? null : await response.json().catch(() => null);
  if (!response.ok) {
    const error = apiErrorSchema.safeParse(payload).data?.error;
    throw new ApiRequestError(response.status, error?.code ?? 'internal', error?.message ?? `Lune's server failed (${response.status})`);
  }
  return schema.parse(payload);
}

/**
 * One authenticated request: signs in first if needed and re-signs in once on 401. Without a session (locked, no wallet
 * yet, storage cleared on an extension reload) nothing is sent: it fails locally as `unauthorized`.
 */
async function request<Schema extends z.ZodType>(schema: Schema, method: Method, path: string, body?: unknown): Promise<z.output<Schema>> {
  const auth = getAuth();
  const token = (await auth.token()) ?? (await auth.refresh());
  if (!token) throw new ApiRequestError(401, 'unauthorized', 'Sign in first');
  let response = await call(method, path, body, token);
  if (response.status === 401) {
    const renewed = await auth.refresh();
    if (renewed) response = await call(method, path, body, renewed);
  }
  return read(response, schema);
}

/** No session and none to be had = this key has no wallet yet (or Lune is locked): the caller shows onboarding/unlock. */
async function orNull<T>(promise: Promise<T>): Promise<T | null> {
  try {
    return await promise;
  } catch (error) {
    if (error instanceof ApiRequestError && error.code === 'unauthorized') return null;
    throw error;
  }
}

/** Device-key login, unauthenticated by design (background only: it holds the key). */
export const deviceAuth = {
  challenge: async (publicKey: string): Promise<DeviceChallenge> => read(await call('POST', '/auth/device/challenge', { publicKey }, null), deviceChallengeSchema),
  /** null = this key has no wallet (or the signature was refused). */
  login: async (login: DeviceLoginRequest): Promise<SessionToken | null> => {
    const response = await call('POST', '/auth/device', login, null);
    return response.status === 401 ? null : read(response, sessionTokenSchema);
  },
};

const id = (value: string) => encodeURIComponent(value);

export const httpApi: LuneApi = {
  getWallet: () => orNull(request(walletOverviewSchema, 'GET', '/wallet')),
  getAllowance: () => orNull(request(allowanceSchema.nullable(), 'GET', '/allowance')),
  listActivity: (cursor) => request(activityPageSchema, 'GET', `/activity${cursor ? `?cursor=${id(cursor)}` : ''}`),
  updateAllowance: (body) => request(approvalSchema, 'PUT', '/allowance', body),
  // Unauthenticated: it creates the account and returns the first session.
  onboard: async (body) => read(await call('POST', '/onboarding', body, null), onboardingResponseSchema),
  listContacts: () => request(z.array(contactSchema), 'GET', '/contacts'),
  checkAddress: (body) => request(lookalikeCheckSchema, 'POST', '/contacts/check', body),
  saveContact: (body) => request(saveContactResponseSchema, 'POST', '/contacts', body),
  removeContactAddress: (addressId) => request(approvalSchema, 'DELETE', `/contacts/addresses/${id(addressId)}`),
  suggestContactName: (body) => request(suggestNameResponseSchema, 'POST', '/contacts/suggest-name', body),
  createSend: (body) => request(approvalSchema, 'POST', '/send', body),
  listSwapTokens: () => request(z.array(swapTokenSchema), 'GET', '/swap/tokens'),
  quoteSwap: (body) => request(swapQuoteSchema, 'POST', '/swap/quote', body),
  createSwap: (body) => request(approvalSchema, 'POST', '/swap', body),
  getTokenHistory: (mint, range) => request(tokenHistorySchema, 'GET', `/market/${id(mint)}/history?range=${range}`),
  listApprovals: (status) => request(z.array(approvalSchema), 'GET', `/approvals${status ? `?status=${status}` : ''}`),
  getApproval: (approvalId) => request(approvalSchema, 'GET', `/approvals/${id(approvalId)}`),
  prepareApproval: (approvalId, body) => request(ownerSignRequestSchema, 'POST', `/approvals/${id(approvalId)}/prepare`, body),
  submitApproval: (approvalId, body) => request(approvalSchema, 'POST', `/approvals/${id(approvalId)}/submit`, body),
  rejectApproval: (approvalId) => request(approvalSchema, 'POST', `/approvals/${id(approvalId)}/reject`, {}),
  listRules: () => request(z.array(ruleSchema), 'GET', '/rules'),
  setRuleStatus: (ruleId, action) => request(ruleSchema, 'POST', `/rules/${id(ruleId)}/${action}`, {}),
  createPairing: () => request(pairingCreatedSchema, 'POST', '/pairing', {}),
  getPairing: (pairingId) => request(pairingSchema, 'GET', `/pairing/${id(pairingId)}`),
  // The new device has no session yet: its key proof / join token is what lets it in.
  createJoin: async (body) => read(await call('POST', '/join', body, null), joinCreatedSchema),
  getJoinStatus: async (joinToken) => read(await call('GET', `/join/status?joinToken=${id(joinToken)}`, undefined, null), joinStatusSchema),
  getJoin: (code) => request(joinSchema, 'GET', `/join/${id(code)}`),
  acceptJoin: (code, body) => request(joinAcceptedSchema, 'POST', `/join/${id(code)}/accept`, body),
  rejectJoin: (code) => request(joinSchema, 'POST', `/join/${id(code)}/reject`, {}),
  cancelJoin: async (joinToken) => read(await call('POST', '/join/cancel', { joinToken }, null), joinStatusSchema),
  subscribe: (listener) => {
    const timer = setInterval(listener, POLL_MS);
    return () => clearInterval(timer);
  },
};
