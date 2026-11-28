/** DEV ONLY — stripped from production builds (DEV_ONLY_ENTRYPOINTS in wxt.config.ts). */
import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { splitShadowRootCss } from 'wxt/utils/split-shadow-root-css';
import contentCss from '@/assets/content.css?inline';
import { SelectionLayer } from '@/components/selection/SelectionLayer';
import { mountPage } from '@/lib/mount';
import { applyTheme, cachedTheme, getSettings, onSettingsChanged } from '@/lib/settings';
import { samplePage } from './fixtures';
import { Playground } from './Playground';

/** Same shadow-root setup as createShadowRootUi in the content script: reset, :root → :host, @property hoisted out. */
function createShadowLayer(): { host: HTMLElement; container: HTMLElement } {
  const host = document.createElement('lune-selection');
  const shadow = host.attachShadow({ mode: 'closed' });
  const { shadowCss, documentCss } = splitShadowRootCss(`:host{all:initial !important;}\n${contentCss.replaceAll(':root', ':host')}`);
  const style = document.createElement('style');
  style.textContent = shadowCss;
  const container = document.createElement('div');
  shadow.append(style, container);
  const documentStyle = document.createElement('style');
  documentStyle.textContent = documentCss;
  document.head.append(documentStyle);
  host.style.cssText = 'position:relative;width:0;height:0;display:block;overflow:visible;z-index:2147483647';
  document.documentElement.append(host);
  return { host, container };
}

const { host, container } = createShadowLayer();
applyTheme(container, cachedTheme());
void getSettings().then((s) => applyTheme(container, s.theme));
onSettingsChanged((s) => applyTheme(container, s.theme));

createRoot(container).render(
  <StrictMode>
    <SelectionLayer host={host} page={samplePage} />
  </StrictMode>,
);
void mountPage(<Playground />);
