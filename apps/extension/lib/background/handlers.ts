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
  type ContactSave,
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
 * frame   = unlock-frame.html, or any of our pages framed inside a tab — any site can embed that page or open it.
 * content = the content script running in a web page.
 */
export type Trust = 'page' | 'frame' | 'content';

/** The one page a web site can load (web-accessible): framed in the save card, or opened as a tab of its own. */
const FRAME_PATH = '/unlock-frame.html';

function trustOf(sender: Sender): Trust {
  if (sender.id !== browser.runtime.id) throw new MessageError('Unknown sender', 'forbidden');
  if (!sender.url?.startsWith(browser.runtime.getURL('/'))) return 'content';
  // Decided by the page, not by where it runs: a site that opens it as a tab (frameId 0) gets no more than one that frames it.
  const framed = sender.tab !== undefined && sender.frameId !== 0;
  return framed || new URL(sender.url).pathname === FRAME_PATH ? 'frame' : 'page';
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

/** The tab and site a content script speaks for — what a contact-save grace is bound to. Null for our own pages. */
function pageScope(sender: Sender): vault.GraceScope | null {
  const url = pageUrl(sender);
  return url && sender.tab?.id !== undefined ? { tabId: sender.tab.id, origin: new URL(url).origin } : null;
}

/** The contact save behind `approvalId` — the only kind of approval a web page or the confirm frame may touch. */
async function contactSave(approvalId: string): Promise<ContactSave> {
  const { status, payload } = await api.getApproval(approvalId);
  if (payload.kind !== 'add_contact_address') throw new MessageError('Only contact saves can be confirmed here', 'forbidden');
  return { status, contactName: payload.contactName, address: payload.address };
}

/**
 * A save confirmed inside a page lets more saves from that tab and site through for 5 minutes. Only the confirm frame
 * in a page earns it (never the popup, a tab of its own, a payment or a device), for the site that asked for the save.
 */
async function startContactGrace(signed: Approval, sender: Sender): Promise<void> {
  const { status, payload } = signed;
  if (status !== 'executed' || payload.kind !== 'add_contact_address' || !payload.sourceUrl || sender.tab?.id === undefined || !sender.frameId) return;
  await vault.startContactGrace({ tabId: sender.tab.id, origin: new URL(payload.sourceUrl).origin });
}

/** Hands a selection to the side panel. The panel itself is opened synchronously by the caller (user-gesture rule). */
export async function stageAskContext(context: Omit<AskContext, 'at'>): Promise<void> {
  await browser.storage.session.set({ [ASK_CONTEXT_KEY]: { ...context, at: Date.now() } satisfies AskContext });
}

type Handlers = {
  [T in Request['type']]: (request: Extract<Request, { type: T }>, trust: Trust, sender: Sender) => Promise<ResponseMap[T]>;
};

const handlers: Handlers = {
  'vault.status': (_request, _trust, sender) => vault.status(pageScope(sender)),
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
  'approval.approve': async ({ approvalId, proof }, trust, sender) => {
    if (trust === 'frame') await contactSave(approvalId);
    await reauthenticate(proof);
    const signed = await signApproval(approvalId);
    if (trust === 'frame') await startContactGrace(signed, sender);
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
      // contact save in this tab, on this site, in the last 5 minutes, which they chose to let through.
      const saved = await api.saveContact({ name, address: parsed, source: 'extension', sourceUrl: pageUrl(sender) ?? undefined });
      return (await vault.contactGraceActive(pageScope(sender))) ? { ...saved, approval: await signApproval(saved.approval.id) } : saved;
    }
    await requireUnlocked();
    const saved = await api.saveContact({ name, address: parsed, source: 'manual', sourceUrl: sourceUrl ?? undefined });
    return { ...saved, approval: await signApproval(saved.approval.id) };
  },
  'contacts.saveStatus': ({ approvalId }) => contactSave(approvalId),
  'contacts.cancelSave': async ({ approvalId }) => {
    await contactSave(approvalId);
    await api.rejectApproval(approvalId);
  },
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
    // A locked wallet tells a web page that it is locked and nothing more: no contact lookups, no new requests.
    if (trust === 'content' && request.type !== 'vault.status' && !(await vault.isUnlocked())) throw new vault.VaultLockedError();
    return await (handlers[request.type] as (r: Request, t: Trust, s: Sender) => Promise<unknown>)(request, trust, sender);
  } catch (error) {
    if (error instanceof WrongPasswordError) throw new MessageError('That password is not right', 'wrong_password');
    if (error instanceof TouchIdFailedError) throw new MessageError("Touch ID didn't open Lune's key. Use your password.", 'forbidden');
    if (error instanceof vault.VaultLockedError) throw new MessageError('Unlock Lune to continue', 'locked');
    if (error instanceof ApiRequestError) throw new MessageError(error.message, API_ERROR_CODES[error.code] ?? 'failed');
    throw error;
  }
}
