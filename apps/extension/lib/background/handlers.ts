/** Background message router: classifies the sender, checks what it may ask for, then runs the request. */
import type { Approval } from '@lune/core/contracts';
import { browser, type Browser } from 'wxt/browser';
import { parseSolanaAddress } from '@/lib/address';
import { api } from '@/lib/api/client';
import { ApiRequestError } from '@/lib/api/http';
import {
  ASK_CONTEXT_KEY,
  CONTENT_SCRIPT_ALLOWED,
  EMBEDDED_FRAME_ALLOWED,
  MessageError,
  type AskContext,
  type ErrorCode,
  type Request,
  type ResponseMap,
} from '@/lib/messaging';
import { WrongPasswordError } from '@/lib/vault/crypto';
import { TouchIdFailedError } from '@/lib/vault/touchId';
import * as vault from '@/lib/vault/vault';
import { approveJoin, joinStatus, leaveJoin, startJoin } from './join';
import { reauthenticate, requireUnlocked, setupWallet, signApproval } from './owner';
import { refreshSession } from './session';

type Sender = Browser.runtime.MessageSender;

/** Server errors keep their meaning across messaging (the server's message is already written for people). */
const API_ERROR_CODES: Partial<Record<ApiRequestError['code'], ErrorCode>> = {
  unauthorized: 'locked',
  forbidden: 'forbidden',
  invalid_request: 'invalid',
  expired: 'expired',
  not_found: 'not_found',
  conflict: 'conflict',
  rate_limited: 'rate_limited',
};

/**
 * page    = our own top-level page (popup, side panel, an extension tab) — full trust.
 * frame   = our page framed inside a web page (unlock-frame.html) — any site can embed it.
 * content = the content script running in a web page.
 */
export type Trust = 'page' | 'frame' | 'content';

function trustOf(sender: Sender): Trust {
  if (sender.id !== browser.runtime.id) throw new MessageError('Unknown sender', 'forbidden');
  if (!sender.url?.startsWith(browser.runtime.getURL('/'))) return 'content';
  return sender.tab && sender.frameId !== 0 ? 'frame' : 'page';
}

function assertAllowed(request: Request, trust: Trust): void {
  if (trust === 'content' && !CONTENT_SCRIPT_ALLOWED.has(request.type)) throw new MessageError('Not allowed from a web page', 'forbidden');
  if (trust === 'frame' && !EMBEDDED_FRAME_ALLOWED.has(request.type)) throw new MessageError('Not allowed from an embedded frame', 'forbidden');
}

function requireAddress(text: string) {
  const address = parseSolanaAddress(text);
  if (!address) throw new MessageError('Not a Solana address', 'invalid');
  return address;
}

/** Source URLs from a web page come from Chrome (sender.url), never from the message, and only http(s). */
function pageUrl(sender: Sender): string | null {
  const url = sender.url ?? sender.tab?.url;
  return url && /^https?:\/\//.test(url) ? url : null;
}

const CONTACT_KINDS = new Set<Approval['payload']['kind']>(['add_contact_address']);

async function requireContactApproval(approvalId: string): Promise<Approval> {
  const approval = await api.getApproval(approvalId);
  if (!CONTACT_KINDS.has(approval.payload.kind)) throw new MessageError('Only contact saves can be confirmed here', 'forbidden');
  return approval;
}

/** Hands a selection to the side panel. The panel itself is opened synchronously by the caller (user-gesture rule). */
export async function stageAskContext(context: Omit<AskContext, 'at'>): Promise<void> {
  await browser.storage.session.set({ [ASK_CONTEXT_KEY]: { ...context, at: Date.now() } satisfies AskContext });
}

type Handlers = {
  [T in Request['type']]: (request: Extract<Request, { type: T }>, trust: Trust, sender: Sender) => Promise<ResponseMap[T]>;
};

const handlers: Handlers = {
  'vault.status': () => vault.status(),
  'vault.unlock': async ({ proof }) => {
    await vault.unlock(proof);
    return vault.status();
  },
  'vault.checkPassword': ({ password }) => vault.verifyPassword(password),
  'touchId.request': () => vault.touchIdRequest(),
  'touchId.enroll': async ({ password, credentialId, salt, prf }) => {
    await vault.enrollTouchId(password, credentialId, salt, prf);
    return vault.status();
  },
  'touchId.disable': async () => {
    await vault.disableTouchId();
    return vault.status();
  },
  'vault.lock': async () => {
    await vault.lock();
    return vault.status();
  },
  'vault.touch': async () => {
    await vault.touch();
    return vault.status();
  },
  'session.refresh': () => refreshSession(),
  'wallet.setup': async ({ password, displayName, allowancePerDay }) => {
    await setupWallet(password, displayName, allowancePerDay);
    return vault.status();
  },
  'approval.approve': async ({ approvalId, proof }, trust) => {
    if (trust === 'frame') await requireContactApproval(approvalId);
    await reauthenticate(proof);
    const signed = await signApproval(approvalId);
    // Only contact saves earn a grace; payments, allowance changes and devices always ask.
    if (CONTACT_KINDS.has(signed.payload.kind)) await vault.startContactGrace();
    return signed;
  },
  'approval.reject': ({ approvalId }) => api.rejectApproval(approvalId),
  'join.start': ({ label, password }) => startJoin(label, password),
  'join.status': () => joinStatus(),
  'join.leave': () => leaveJoin(),
  'join.approve': ({ code, proof }) => approveJoin(code, proof),
  'contacts.check': ({ address }) => api.checkAddress({ address: requireAddress(address) }),
  'contacts.save': async ({ name, address, sourceUrl }, trust, sender) => {
    const parsed = requireAddress(address);
    if (trust === 'content') {
      // A click inside a web page is not proof of intent (overlays, clickjacking): only create the approval here.
      // The owner confirms it in unlock-frame.html (extension origin) → approval.approve — unless they did so for a
      // contact save in the last 5 minutes, which they chose to let through.
      const saved = await api.saveContact({ name, address: parsed, source: 'extension', sourceUrl: pageUrl(sender) ?? undefined });
      return (await vault.contactGraceActive()) ? { ...saved, approval: await signApproval(saved.approval.id) } : saved;
    }
    await requireUnlocked();
    const saved = await api.saveContact({ name, address: parsed, source: 'manual', sourceUrl: sourceUrl ?? undefined });
    return { ...saved, approval: await signApproval(saved.approval.id) };
  },
  'contacts.saveStatus': async ({ approvalId }) => ({ status: (await requireContactApproval(approvalId)).status }),
  'contacts.suggestName': ({ context }) => api.suggestContactName(context),
  'contacts.removeAddress': async ({ addressId }) => {
    await requireUnlocked();
    return signApproval((await api.removeContactAddress(addressId)).id);
  },
  'allowance.update': async ({ periodLimit, proof }) => {
    await reauthenticate(proof);
    return signApproval((await api.updateAllowance({ periodLimit, periodSeconds: 86_400 })).id);
  },
};

export async function handle(request: Request, sender: Sender): Promise<unknown> {
  const trust = trustOf(sender);
  assertAllowed(request, trust);
  try {
    return await (handlers[request.type] as (r: Request, t: Trust, s: Sender) => Promise<unknown>)(request, trust, sender);
  } catch (error) {
    if (error instanceof WrongPasswordError) throw new MessageError('That password is not right', 'wrong_password');
    if (error instanceof TouchIdFailedError) throw new MessageError("Touch ID didn't open Lune's key. Use your password.", 'forbidden');
    if (error instanceof vault.VaultLockedError) throw new MessageError('Unlock Lune to continue', 'locked');
    if (error instanceof ApiRequestError) throw new MessageError(error.message, API_ERROR_CODES[error.code] ?? 'failed');
    throw error;
  }
}
