import type { LookalikeCheck } from '@lune/core/contracts';
import type { SolanaAddress } from '@lune/core/types';
import { useEffect, useState } from 'react';
import { send } from '@/lib/messaging';

/** The contacts check for an address on the page (known / lookalike / new); null until it answers or when it fails. */
export function useAddressCheck(address: SolanaAddress): LookalikeCheck | null {
  const [check, setCheck] = useState<LookalikeCheck | null>(null);
  useEffect(() => {
    let live = true;
    send({ type: 'contacts.check', address }).then(
      (result) => live && setCheck(result),
      () => {
        // Locked or offline: the chip just offers Save, and the card checks again.
      },
    );
    return () => {
      live = false;
    };
  }, [address]);
  return check;
}
