import { createRequire } from 'node:module';
import tailwindcss from '@tailwindcss/vite';
import { defineConfig } from 'wxt';

const require = createRequire(import.meta.url);

/** Latin woff2 files copied to `/fonts` so every context (pages, side panel, content script) loads them by runtime URL. */
const FONT_FILES = {
  'fonts/geist.woff2': '@fontsource-variable/geist/files/geist-latin-wght-normal.woff2',
  'fonts/geist-mono.woff2': '@fontsource-variable/geist-mono/files/geist-mono-latin-wght-normal.woff2',
  'fonts/instrument-serif.woff2': '@fontsource/instrument-serif/files/instrument-serif-latin-400-normal.woff2',
  'fonts/instrument-serif-italic.woff2': '@fontsource/instrument-serif/files/instrument-serif-latin-400-italic.woff2',
} as const;

/** The Lune web app + API (no CORS: the extension reaches it with a host permission). Same default as lib/env.ts. */
const APP_ORIGIN = new URL((import.meta.env.WXT_APP_URL as string | undefined) ?? 'http://localhost:3000').origin;
/** A build for another server gets its own folder (`.output/chrome-mv3-lune.stonech.at`), so it never replaces the local one. */
const APP_HOST = new URL(APP_ORIGIN).hostname;
const OUT_DIR_SUFFIX = APP_HOST === 'localhost' ? '' : `-${APP_HOST}`;

/** Entrypoints that exist only for local testing and must never ship. */
const DEV_ONLY_ENTRYPOINTS = new Set(['playground']);

// See https://wxt.dev/api/reference/wxt/interfaces/inlineconfig.html
export default defineConfig({
  modules: ['@wxt-dev/module-react'],
  dev: { server: { port: 3001 } },
  outDirTemplate: `{{browser}}-mv{{manifestVersion}}{{modeSuffix}}${OUT_DIR_SUFFIX}`,
  vite: () => ({ plugins: [tailwindcss()] }),
  manifest: {
    name: 'Lune',
    description: 'An AI wallet that explains every move — and can only spend what the chain allows.',
    permissions: ['storage', 'sidePanel', 'contextMenus', 'alarms', 'notifications'],
    host_permissions: [`${APP_ORIGIN}/*`],
    action: { default_title: 'Lune' },
    web_accessible_resources: [
      { resources: ['fonts/*.woff2', 'unlock-frame.html'], matches: ['<all_urls>'] },
    ],
  },
  hooks: {
    'build:publicAssets': (_wxt, files) => {
      for (const [relativeDest, pkgPath] of Object.entries(FONT_FILES)) {
        files.push({ relativeDest, absoluteSrc: require.resolve(pkgPath) });
      }
    },
    'entrypoints:resolved': (wxt, entrypoints) => {
      if (wxt.config.mode !== 'production') return;
      for (let i = entrypoints.length - 1; i >= 0; i--) {
        if (DEV_ONLY_ENTRYPOINTS.has(entrypoints[i]!.name)) entrypoints.splice(i, 1);
      }
    },
  },
});
