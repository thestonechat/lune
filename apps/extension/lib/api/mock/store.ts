/** MOCK — demo state persisted in chrome.storage.local so popup, side panel, background and content script share it. */
import { browser } from 'wxt/browser';
import { initialState, type MockState } from './data';

const KEY = 'lune:mock';

export async function readState(): Promise<MockState> {
  const stored = (await browser.storage.local.get(KEY))[KEY] as MockState | undefined;
  return stored?.version === 2 ? stored : initialState();
}

export async function writeState(state: MockState): Promise<void> {
  await browser.storage.local.set({ [KEY]: state });
}

/** Read → mutate → write. Returns whatever `fn` returns. */
export async function update<T>(fn: (state: MockState) => T): Promise<T> {
  const state = await readState();
  const result = fn(state);
  await writeState(state);
  return result;
}

export async function resetState(): Promise<void> {
  await browser.storage.local.remove(KEY);
}

export function onStateChanged(listener: () => void): () => void {
  const handler = (changes: Record<string, unknown>, area: string) => {
    if (area === 'local' && KEY in changes) listener();
  };
  browser.storage.onChanged.addListener(handler);
  return () => browser.storage.onChanged.removeListener(handler);
}

/** Network-ish latency so loading states are visible in the demo. */
export const latency = (ms = 220) => new Promise<void>((resolve) => setTimeout(resolve, ms));
