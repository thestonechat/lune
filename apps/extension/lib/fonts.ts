import { browser, type PublicPath } from 'wxt/browser';

/** Files are copied to /fonts by the `build:publicAssets` hook in wxt.config.ts. */
const FACES = [
  { family: 'Geist', file: 'geist.woff2', descriptors: { weight: '100 900' } },
  { family: 'Geist Mono', file: 'geist-mono.woff2', descriptors: { weight: '100 900' } },
  { family: 'Instrument Serif', file: 'instrument-serif.woff2', descriptors: { style: 'normal' } },
  { family: 'Instrument Serif', file: 'instrument-serif-italic.woff2', descriptors: { style: 'italic' } },
] as const;

let loaded = false;

/**
 * Registers Lune's fonts on the current document. Works in extension pages and in content scripts
 * (shadow roots can use document-level faces, but not @font-face declared inside them).
 */
export function loadFonts(): void {
  if (loaded) return;
  loaded = true;
  for (const { family, file, descriptors } of FACES) {
    const url = browser.runtime.getURL(`/fonts/${file}` as PublicPath);
    const face = new FontFace(family, `url("${url}") format("woff2")`, { display: 'swap', ...descriptors });
    document.fonts.add(face);
    face.load().catch(() => {
      // Pages with a strict font-src CSP can refuse extension fonts; the theme's system fallbacks take over.
    });
  }
}
