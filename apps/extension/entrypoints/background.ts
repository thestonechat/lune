import { browser } from 'wxt/browser';
import { setAuth, writeToken } from '@/lib/api/auth';
import { assertAllowed, handle, stageAskContext, trustOf } from '@/lib/background/handlers';
import { backgroundAuth } from '@/lib/background/session';
import { warmCache } from '@/lib/background/warm';
import { clearCache } from '@/lib/query-cache';
import { broadcast, isLuneEvent, MessageError, requestSchema, type RequestType } from '@/lib/messaging';
import { CONTENT_EVENT, type ContentEvent } from '@/lib/content-events';
import * as vault from '@/lib/vault/vault';

const POLL_ALARM = 'lune:poll';
const MENU_SAVE = 'lune:save-address';
const MENU_ASK = 'lune:ask';
const SEEN_APPROVALS_KEY = 'lune:seen-approvals';

/** Requests that change server data: the warm cache is refreshed right after them. */
const MUTATIONS: ReadonlySet<RequestType> = new Set([
  'wallet.setup',
  'approval.approve',
  'approval.reject',
  'contacts.save',
  'contacts.removeAddress',
  'allowance.update',
  'join.approve',
]);

const warn = (error: unknown) => console.warn('Lune background:', error);

/**
 * Re-warms the popup's cache, then updates the toolbar badge (pending approvals) and notifies about approvals we
 * have not seen yet.
 */
async function sync(): Promise<void> {
  const approvals = await warmCache();
  if (!(await vault.exists())) {
    await browser.action.setBadgeText({ text: '' });
    return;
  }
  if (!approvals) return;
  // In-page contact saves are confirmed right there in the card; an abandoned one shouldn't nag from the toolbar.
  const pending = approvals.filter((a) => a.status === 'pending' && a.payload.kind !== 'add_contact_address');
  await browser.action.setBadgeBackgroundColor({ color: '#e7c07a' }); // theme --lune-warn (manifest APIs take literal colors)
  await browser.action.setBadgeTextColor?.({ color: '#0a111d' }); // theme --lune-bg
  await browser.action.setBadgeText({ text: pending.length ? String(pending.length) : '' });

  const seen = new Set(((await browser.storage.session.get(SEEN_APPROVALS_KEY))[SEEN_APPROVALS_KEY] as string[] | undefined) ?? []);
  for (const approval of pending) {
    if (seen.has(approval.id) || approval.requestedVia === 'extension') continue;
    seen.add(approval.id);
    browser.notifications
      .create(approval.id, {
        type: 'basic',
        iconUrl: browser.runtime.getURL('/icon/128.png'),
        title: 'Lune needs your OK',
        message: approval.reason ?? 'The AI asked for something outside its allowance.',
        priority: 2,
      })
      .catch(warn);
  }
  await browser.storage.session.set({ [SEEN_APPROVALS_KEY]: [...seen] });
}

function sendToTab(tabId: number, event: ContentEvent): void {
  browser.tabs.sendMessage(tabId, { [CONTENT_EVENT]: event }).catch(() => {
    // No content script in this tab (chrome:// pages, the Web Store, tabs opened before install).
  });
}

export default defineBackground(() => {
  setAuth(backgroundAuth);

  browser.runtime.onInstalled.addListener(() => {
    browser.contextMenus.removeAll(() => {
      browser.contextMenus.create({ id: MENU_SAVE, title: 'Save address to Lune…', contexts: ['selection'] });
      browser.contextMenus.create({ id: MENU_ASK, title: 'Ask Lune about “%s”', contexts: ['selection'] });
    });
  });

  browser.contextMenus.onClicked.addListener((info, tab) => {
    const text = info.selectionText?.trim();
    if (!text || tab?.id === undefined) return;
    if (info.menuItemId === MENU_SAVE) sendToTab(tab.id, { type: 'open-save', text });
    if (info.menuItemId === MENU_ASK) {
      browser.sidePanel.open({ tabId: tab.id }).catch(warn); // must stay synchronous inside the click (user gesture)
      stageAskContext({ selection: text, url: tab.url ?? null, title: tab.title ?? null }).catch(warn);
    }
  });

  browser.runtime.onMessage.addListener((message, sender, sendResponse) => {
    if (isLuneEvent(message)) return;
    const parsed = requestSchema.safeParse(message);
    if (!parsed.success) {
      sendResponse({ ok: false, error: 'Invalid request', code: 'invalid' });
      return;
    }
    // sidePanel.open() only works synchronously within the user gesture that sent this message.
    if (parsed.data.type === 'agent.askAbout' && sender.tab?.id !== undefined) {
      try {
        assertAllowed(parsed.data, trustOf(sender));
        browser.sidePanel.open({ tabId: sender.tab.id }).catch(warn);
      } catch {
        // handle() below reports the error.
      }
    }
    handle(parsed.data, sender).then(
      (data) => {
        sendResponse({ ok: true, data });
        if (MUTATIONS.has(parsed.data.type)) sync().catch(warn);
      },
      (error: unknown) =>
        sendResponse({
          ok: false,
          error: error instanceof Error ? error.message : 'Something went wrong',
          code: error instanceof MessageError ? error.code : 'failed',
        }),
    );
    return true;
  });

  browser.alarms.onAlarm.addListener((alarm) => {
    if (alarm.name === vault.AUTO_LOCK_ALARM) vault.enforceAutoLock().catch(warn);
    if (alarm.name === POLL_ALARM) sync().catch(warn);
  });

  browser.notifications.onClicked.addListener(() => {
    browser.action.openPopup?.().catch(() => {});
  });

  vault.onLockChange(() => {
    broadcast({ lune: 'vault-changed' });
    sync().catch(warn);
  });
  vault.watchRecordRemoval(() => void Promise.all([writeToken(null), clearCache()]).catch(warn));
  browser.alarms.create(POLL_ALARM, { periodInMinutes: 0.5 }).catch(warn); // Chrome's minimum; no Realtime yet
  sync().catch(warn);
});
