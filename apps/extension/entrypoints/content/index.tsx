import '@/assets/content.css';
import { StrictMode } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { browser } from 'wxt/browser';
import type { ContentScriptContext } from 'wxt/utils/content-script-context';
import { createShadowRootUi } from 'wxt/utils/content-script-ui/shadow-root';
import { defineContentScript } from 'wxt/utils/define-content-script';
import { SelectionLayer } from '@/components/selection/SelectionLayer';
import { currentPage, currentSelectionRange, useSelectionCard } from '@/components/selection/store';
import { readPageSelection } from '@/hooks/useSelectionAnchor';
import { readContentEvent } from '@/lib/content-events';
import { loadFonts } from '@/lib/fonts';
import { applyTheme, getSettings, onSettingsChanged } from '@/lib/settings';

/** Events stopped at our shadow root, so typing or clicking in the card never triggers the page's own handlers. */
const ISOLATED_EVENTS = ['keydown', 'keyup', 'keypress', 'input', 'pointerdown', 'pointerup', 'mousedown', 'mouseup', 'click', 'dblclick', 'focusin', 'focusout'];

/** Creates and mounts the shadow-root UI once, on first need — pages where nothing is selected never get it. */
function lazyUi(ctx: ContentScriptContext): () => Promise<void> {
  let mounting: Promise<void> | null = null;

  const create = async () => {
    const settings = await getSettings();
    const ui = await createShadowRootUi<Root>(ctx, {
      name: 'lune-selection',
      position: 'overlay',
      zIndex: 2147483647,
      // <html> rather than <body>: a transformed or zoomed body would break our fixed positioning.
      anchor: 'html',
      // Closed: page scripts can't reach in (the card shows contact names from the lookalike check).
      mode: 'closed',
      isolateEvents: ISOLATED_EVENTS,
      onMount: (container, _shadow, host) => {
        loadFonts();
        applyTheme(container, settings.theme);
        const root = createRoot(container);
        root.render(
          <StrictMode>
            <SelectionLayer host={host} />
          </StrictMode>,
        );
        return root;
      },
      onRemove: (root) => root?.unmount(),
    });
    ui.mount();

    const follow = () => void getSettings().then((s) => applyTheme(ui.uiContainer, s.theme));
    ctx.onInvalidated(onSettingsChanged((s) => applyTheme(ui.uiContainer, s.theme)));
    ctx.addEventListener(matchMedia('(prefers-color-scheme: light)'), 'change', follow);
  };

  return () => (mounting ??= create());
}

export default defineContentScript({
  matches: ['<all_urls>'],
  cssInjectionMode: 'ui',
  async main(ctx) {
    const ensureUi = lazyUi(ctx);

    // Mount when a selection worth reacting to settles; from then on the React layer tracks the selection itself.
    const maybeMount = () => {
      if (readPageSelection(null)) void ensureUi();
    };
    ctx.addEventListener(document, 'pointerup', () => ctx.setTimeout(maybeMount, 0), { capture: true, passive: true });
    ctx.addEventListener(document, 'keyup', () => ctx.setTimeout(maybeMount, 0), { capture: true, passive: true });

    // Context menu "Save address to Lune…": open the card at the current selection (top-right when there is none).
    const onMessage = (message: unknown) => {
      const event = readContentEvent(message);
      if (!event) return;
      const range = currentSelectionRange();
      void ensureUi().then(() => useSelectionCard.getState().open({ text: event.text, range, page: currentPage() }));
    };
    browser.runtime.onMessage.addListener(onMessage);
    ctx.onInvalidated(() => browser.runtime.onMessage.removeListener(onMessage));
  },
});
