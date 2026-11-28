import { browser } from 'wxt/browser';
import { z } from 'zod';

export const AUTO_LOCK_OPTIONS = [5, 15, 30, 60] as const;
export const THEME_OPTIONS = ['night', 'day', 'system'] as const;

const settingsSchema = z.object({
  autoLockMinutes: z.number().int().min(1).max(24 * 60).catch(15),
  theme: z.enum(THEME_OPTIONS).catch('night'),
});
export type Settings = z.infer<typeof settingsSchema>;
export type ThemeSetting = Settings['theme'];

const KEY = 'lune:settings';
const THEME_CACHE_KEY = 'lune:theme';
export const DEFAULT_SETTINGS: Settings = { autoLockMinutes: 15, theme: 'night' };

export async function getSettings(): Promise<Settings> {
  const stored = (await browser.storage.local.get(KEY))[KEY];
  return { ...DEFAULT_SETTINGS, ...settingsSchema.partial().catch({}).parse(stored ?? {}) };
}

export async function updateSettings(patch: Partial<Settings>): Promise<Settings> {
  const next = settingsSchema.parse({ ...(await getSettings()), ...patch });
  await browser.storage.local.set({ [KEY]: next });
  cacheTheme(next.theme);
  return next;
}

export function onSettingsChanged(listener: (settings: Settings) => void): () => void {
  const handler = (changes: Record<string, { newValue?: unknown }>, area: string) => {
    if (area === 'local' && KEY in changes) void getSettings().then(listener);
  };
  browser.storage.onChanged.addListener(handler);
  return () => browser.storage.onChanged.removeListener(handler);
}

export function resolveTheme(theme: ThemeSetting): 'night' | 'day' {
  if (theme !== 'system') return theme;
  return matchMedia('(prefers-color-scheme: light)').matches ? 'day' : 'night';
}

/** Applies the theme to an element (`<html>` on pages, the shadow-root container in content scripts). */
export function applyTheme(el: HTMLElement, theme: ThemeSetting): void {
  if (resolveTheme(theme) === 'day') el.dataset.theme = 'light';
  else delete el.dataset.theme;
}

/** Extension pages share one origin, so a localStorage mirror lets them paint the right theme before storage resolves. */
const isExtensionPage = () => typeof location !== 'undefined' && location.protocol.endsWith('-extension:');

function cacheTheme(theme: ThemeSetting): void {
  if (!isExtensionPage()) return; // never write into a web page's localStorage from a content script
  try {
    localStorage.setItem(THEME_CACHE_KEY, theme);
  } catch {
    // Storage blocked — the stored setting still applies once it loads.
  }
}

export function cachedTheme(): ThemeSetting {
  if (!isExtensionPage()) return DEFAULT_SETTINGS.theme;
  try {
    const value = localStorage.getItem(THEME_CACHE_KEY);
    return THEME_OPTIONS.find((t) => t === value) ?? DEFAULT_SETTINGS.theme;
  } catch {
    return DEFAULT_SETTINGS.theme;
  }
}
