import { useEffect } from 'react';
import { applyTheme, cachedTheme, getSettings, onSettingsChanged } from '@/lib/settings';

/** Applies the saved theme to `<html>` (instantly from the cache, then from storage) and follows changes. */
export function useTheme(): void {
  useEffect(() => {
    const root = document.documentElement;
    applyTheme(root, cachedTheme());
    void getSettings().then((s) => applyTheme(root, s.theme));
    const media = matchMedia('(prefers-color-scheme: light)');
    const follow = () => void getSettings().then((s) => applyTheme(root, s.theme));
    media.addEventListener('change', follow);
    const off = onSettingsChanged((s) => applyTheme(root, s.theme));
    return () => {
      media.removeEventListener('change', follow);
      off();
    };
  }, []);
}
