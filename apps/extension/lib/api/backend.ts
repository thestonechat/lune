/**
 * Which backend the extension talks to. Production is always the real server; dev builds can flip to the in-browser
 * mock from the scenario panel (the mock's seeded scenarios need it). Kept in sync across every extension context.
 */
import { browser } from 'wxt/browser';

export type Backend = 'real' | 'mock';

const BACKEND_KEY = 'lune:dev-backend';
const parse = (value: unknown): Backend => (value === 'mock' ? 'mock' : 'real');

let current: Backend = 'real';
const listeners = new Set<(backend: Backend) => void>();

const loaded: Promise<void> = import.meta.env.DEV
  ? browser.storage.local.get(BACKEND_KEY).then((stored) => change(parse(stored[BACKEND_KEY])))
  : Promise.resolve();

if (import.meta.env.DEV) {
  browser.storage.local.onChanged.addListener((changes) => {
    if (BACKEND_KEY in changes) change(parse(changes[BACKEND_KEY]?.newValue));
  });
}

function change(next: Backend): void {
  if (next === current) return;
  current = next;
  for (const listener of listeners) listener(next);
}

/** The active backend (waits for the stored dev choice on first use). */
export async function currentBackend(): Promise<Backend> {
  await loaded;
  return current;
}

/** Fires when the dev switcher changes backend. Returns an unsubscribe. */
export function onBackendChange(listener: (backend: Backend) => void): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

/** Dev only. */
export async function setBackend(backend: Backend): Promise<void> {
  await browser.storage.local.set({ [BACKEND_KEY]: backend });
  change(backend);
}
