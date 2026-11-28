import { ReceivePanel } from '@lune/ui/wallet';
import { useQuery } from '@tanstack/react-query';
import { ScreenHeader } from '@/components/ui/ScreenHeader';
import { api } from '@/lib/api/client';
import { queries } from '@/lib/queries';
import { useRouter } from '../router';

/** Receive: the vault address (never the smart-account config address) as a QR, with copy. */
export function ReceiveScreen() {
  const back = useRouter((s) => s.back);
  const wallet = useQuery(queries.wallet(api));
  return (
    <>
      <ScreenHeader title="Receive" onBack={back} />
      <div className="scrollbar-thin flex-1 overflow-y-auto px-4 pt-2 pb-6">
        <ReceivePanel address={wallet.data?.wallet.vaultAddress ?? null} compact />
      </div>
    </>
  );
}
