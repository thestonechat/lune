import { useCallback, useEffect, useState } from 'react';
import { browser } from 'wxt/browser';

/**
 * Opens the Lune side panel (chat) from the popup, then closes the popup.
 * `sidePanel.open` only works synchronously inside the click's user gesture, so the window id is resolved on mount.
 */
export function useOpenSidePanel(): { open: () => void; ready: boolean } {
  const [windowId, setWindowId] = useState<number | null>(null);

  useEffect(() => {
    let alive = true;
    browser.windows
      .getCurrent()
      .then((win) => alive && setWindowId(win.id ?? null))
      .catch(() => {});
    return () => {
      alive = false;
    };
  }, []);

  const open = useCallback(() => {
    if (windowId === null) return;
    browser.sidePanel
      .open({ windowId })
      .then(() => window.close())
      .catch(() => {});
  }, [windowId]);

  return { open, ready: windowId !== null };
}
