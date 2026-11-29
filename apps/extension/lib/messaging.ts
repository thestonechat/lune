/**
 * Typed messages between UI contexts and the background service worker (the only holder of the owner key).
 * Requests are validated with zod in the background; senders get a typed response or a thrown Error.
 */
import {
  joinCodeSchema,
  suggestNameRequestSchema,
  type Approval,
  type ApprovalStatus,
  type LookalikeCheck,
  type SaveContactResponse,
  type SuggestNameResponse,
} from '@lune/core/contracts';
import type { SolanaAddress } from '@lune/core/types';
import { browser } from 'wxt/browser';
import { z } from 'zod';
import type { JoinProgress, JoinStarted } from '@/lib/background/join';
import type { TouchIdRequest } from '@/lib/vault/touchId';
import type { OwnerProof, VaultStatus } from '@/lib/vault/vault';

const password = z.string().min(1).max(512);
/** Touch ID's PRF output: 32 bytes, base64. */
const prf = z.base64().length(44);
/** The owner's password, or Touch ID (see lib/vault/touchId.ts). Both open the same key. */
const proof = z.union([z.object({ password }), z.object({ touchId: prf })]) satisfies z.ZodType<OwnerProof>;
const id = z.uuid();
const address = z.string().min(32).max(44);

export const requestSchema = z.discriminatedUnion('type', [
  z.object({ type: z.literal('vault.status') }),
  z.object({ type: z.literal('vault.unlock'), proof }),
  /** Settings → Touch ID: check the password before a passkey is made for it (no orphan passkeys on a typo). */
  z.object({ type: z.literal('vault.checkPassword'), password }),
  /** The credential + PRF input to ask Touch ID with; null when it's off. */
  z.object({ type: z.literal('touchId.request') }),
  z.object({ type: z.literal('touchId.enroll'), password, credentialId: z.base64url().min(16).max(1366), salt: prf, prf }),
  z.object({ type: z.literal('touchId.disable') }),
  z.object({ type: z.literal('vault.lock') }),
  z.object({ type: z.literal('vault.touch') }),
  /** Extension pages after a 401: log in again with the device key (needs Lune unlocked). */
  z.object({ type: z.literal('session.refresh') }),
  /** Onboarding: create the owner key, the smart account, and grant the AI its first allowance. */
  z.object({ type: z.literal('wallet.setup'), password, displayName: z.string().trim().min(1).max(64), allowancePerDay: z.string().regex(/^\d+$/) }),
  /** Owner-sign a pending approval. High-risk, so the owner proves presence (password / Touch ID) even while unlocked. */
  z.object({ type: z.literal('approval.approve'), approvalId: id, proof }),
  z.object({ type: z.literal('approval.reject'), approvalId: id }),
  /** "I already have Lune" on this new browser: make (or unlock) the device key and ask to join. No password = a fresh code. */
  z.object({ type: z.literal('join.start'), label: z.string().trim().min(1).max(64), password: password.optional() }),
  z.object({ type: z.literal('join.status') }),
  /** "Not my wallet": discard this browser's key and vault (only while joining, before a session). */
  z.object({ type: z.literal('join.leave') }),
  /** Owner device: accept a join code and owner-sign the new key onto the wallet. */
  z.object({ type: z.literal('join.approve'), code: joinCodeSchema, proof }),
  z.object({ type: z.literal('contacts.check'), address }),
  /**
   * From a content script this only creates the approval; the owner confirms it (password / Touch ID) in
   * unlock-frame.html. Within 5 minutes of such a confirmation in the same tab, on the same site
   * (`VaultStatus.contactGraceUntil`), it is signed at once.
   */
  z.object({ type: z.literal('contacts.save'), name: z.string().trim().min(1).max(64), address, sourceUrl: z.url().nullable() }),
  /** A contact-save approval: what the confirm frame shows, and how the in-page card sees its confirmation land. */
  z.object({ type: z.literal('contacts.saveStatus'), approvalId: id }),
  /** The card was closed before the owner confirmed: the save is taken back instead of being left waiting. */
  z.object({ type: z.literal('contacts.cancelSave'), approvalId: id }),
  /** Page text around a selected address (never the address itself) → a name to prefill in the save card. */
  z.object({ type: z.literal('contacts.suggestName'), context: suggestNameRequestSchema }),
  z.object({ type: z.literal('contacts.removeAddress'), addressId: id }),
  z.object({ type: z.literal('allowance.update'), periodLimit: z.string().regex(/^\d+$/), proof }),
]);
export type Request = z.infer<typeof requestSchema>;
export type RequestType = Request['type'];

/** A contact save and where it stands: whose address the owner is asked to confirm, and whether they did. */
export interface ContactSave {
  status: ApprovalStatus;
  contactName: string;
  address: SolanaAddress;
}

export interface ResponseMap {
  'vault.status': VaultStatus;
  'vault.unlock': VaultStatus;
  'vault.checkPassword': void;
  'touchId.request': TouchIdRequest | null;
  'touchId.enroll': VaultStatus;
  'touchId.disable': VaultStatus;
  'vault.lock': VaultStatus;
  'vault.touch': VaultStatus;
  'session.refresh': string | null;
  'wallet.setup': VaultStatus;
  'approval.approve': Approval;
  'approval.reject': Approval;
  'join.start': JoinStarted;
  'join.status': JoinProgress;
  'join.leave': void;
  'join.approve': Approval;
  'contacts.check': LookalikeCheck;
  'contacts.save': SaveContactResponse;
  'contacts.saveStatus': ContactSave;
  'contacts.cancelSave': void;
  'contacts.suggestName': SuggestNameResponse;
  'contacts.removeAddress': Approval;
  'allowance.update': Approval;
}

/** Message types a content script (running inside arbitrary web pages) may send. */
export const CONTENT_SCRIPT_ALLOWED: ReadonlySet<RequestType> = new Set(['vault.status', 'contacts.check', 'contacts.save', 'contacts.saveStatus', 'contacts.cancelSave', 'contacts.suggestName']);

/**
 * unlock-frame.html is only as trusted as what the user types into it: any site can embed it or open it. It may show
 * the contact save it is asked to confirm, unlock, and confirm that save with the password or Touch ID — nothing else.
 */
export const EMBEDDED_FRAME_ALLOWED: ReadonlySet<RequestType> = new Set(['vault.status', 'vault.unlock', 'touchId.request', 'approval.approve', 'contacts.saveStatus']);

type Envelope<T> = { ok: true; data: T } | { ok: false; error: string; code?: ErrorCode };
export type ErrorCode = 'locked' | 'wrong_password' | 'invalid' | 'forbidden' | 'expired' | 'not_found' | 'conflict' | 'rate_limited' | 'failed';

export class MessageError extends Error {
  constructor(message: string, readonly code: ErrorCode = 'failed') {
    super(message);
    this.name = 'MessageError';
  }
}

export async function send<T extends RequestType>(request: Extract<Request, { type: T }>): Promise<ResponseMap[T]> {
  const reply = (await browser.runtime.sendMessage(request)) as Envelope<ResponseMap[T]> | undefined;
  if (!reply) throw new MessageError('Lune background is not responding');
  if (!reply.ok) throw new MessageError(reply.error, reply.code);
  return reply.data;
}

// ── Background → UI events ───────────────────────────────────────────────────

/** Data changes reach pages through `api.subscribe`; the vault lives here, so its changes are broadcast. */
export type LuneEvent = { lune: 'vault-changed' };

export function isLuneEvent(message: unknown): message is LuneEvent {
  return typeof message === 'object' && message !== null && 'lune' in message;
}

/** Broadcast to every open extension page. Silently no-ops when none are open. */
export function broadcast(event: LuneEvent): void {
  browser.runtime.sendMessage(event).catch(() => {});
}

export function onLuneEvent(listener: (event: LuneEvent) => void): () => void {
  const handler = (message: unknown) => {
    if (isLuneEvent(message)) listener(message);
  };
  browser.runtime.onMessage.addListener(handler);
  return () => browser.runtime.onMessage.removeListener(handler);
}

// ── Side panel hand-off (context menu "Ask Lune about …") ──────────────────────

export const ASK_CONTEXT_KEY = 'lune:ask-context';
export const askContextSchema = z.object({ selection: z.string(), url: z.string().nullable(), title: z.string().nullable(), at: z.number() });
export type AskContext = z.infer<typeof askContextSchema>;
