import { useSecondsLeft } from '@lune/ui/wallet';
import { useCallback, useEffect, useState } from 'react';
import { formatCountdown } from '@/lib/format';
import { send } from '@/lib/messaging';

/**
 * The contact-save grace for "Saving without asking for 4:32": `left` is the time remaining, or null when the next
 * save will ask. Plain messaging, no React Query, so the in-page save card can use it. Call `refresh` after a save.
 */
export function useContactGrace() {
  const [until, setUntil] = useState<number | null>(null);
  const refresh = useCallback(() => {
    send({ type: 'vault.status' }).then(
      (status) => setUntil(status.contactGraceUntil),
      () => setUntil(null),
    );
  }, []);
  useEffect(refresh, [refresh]);
  const seconds = useSecondsLeft(until === null ? null : new Date(until).toISOString());
  return { left: seconds ? formatCountdown(seconds * 1000) : null, refresh };
}
