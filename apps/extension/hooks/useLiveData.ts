import { useQueryClient } from '@tanstack/react-query';
import { useEffect } from 'react';
import { api } from '@/lib/api/client';
import { onLuneEvent, send } from '@/lib/messaging';
import { serverDomains } from '@/lib/queries';
import { vaultKeys } from './useVault';

const TOUCH_EVERY_MS = 30_000;

/**
 * Keeps an open page in sync: server changes → invalidate server queries; vault changes → refetch lock state and Touch ID.
 * User activity on the page extends the auto-lock deadline (throttled).
 */
export function useLiveData(): void {
  const client = useQueryClient();

  useEffect(() => {
    const offApi = api.subscribe(() => {
      for (const key of serverDomains) void client.invalidateQueries({ queryKey: key });
    });
    // Lock state and the Touch ID set-up (changed in another page) both live under ['vault'].
    const offVault = onLuneEvent(() => void client.invalidateQueries({ queryKey: vaultKeys.all }));
    return () => {
      offApi();
      offVault();
    };
  }, [client]);

  useEffect(() => {
    if (window.top !== window) return; // framed inside a web page: activity there must not keep the wallet unlocked
    let last = 0;
    const touch = () => {
      if (Date.now() - last < TOUCH_EVERY_MS) return;
      last = Date.now();
      send({ type: 'vault.touch' }).catch(() => {});
    };
    touch();
    window.addEventListener('pointerdown', touch);
    window.addEventListener('keydown', touch);
    return () => {
      window.removeEventListener('pointerdown', touch);
      window.removeEventListener('keydown', touch);
    };
  }, []);
}
