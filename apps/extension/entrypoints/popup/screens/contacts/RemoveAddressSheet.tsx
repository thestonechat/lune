import type { ContactAddress } from '@lune/core/contracts';
import { Trash2 } from 'lucide-react';
import { useEffect, useState } from 'react';
import { AddressText } from '@/components/ui/AddressText';
import { Button } from '@/components/ui/Button';
import { Callout } from '@/components/ui/Callout';
import { Sheet } from '@/components/ui/Sheet';
import { useRemoveContactAddress } from '@/hooks/useRemoveContactAddress';
import { MessageError } from '@/lib/messaging';

interface RemoveAddressSheetProps {
  /** The address being confirmed; null = closed. */
  address: ContactAddress | null;
  contactName: string;
  onClose: () => void;
}

function errorText(error: Error | null): string | null {
  if (!error) return null;
  return error instanceof MessageError && error.code === 'locked' ? 'Unlock Lune to continue.' : error.message;
}

/** Confirmation before a saved address is removed. Your device key confirms the change in the background. */
export function RemoveAddressSheet({ address, contactName, onClose }: RemoveAddressSheetProps) {
  const remove = useRemoveContactAddress();
  const { reset } = remove;
  // Keep the last address rendered while the sheet animates out.
  const [shown, setShown] = useState(address);
  if (address && address !== shown) setShown(address);

  useEffect(() => {
    if (address) reset();
  }, [address, reset]);

  const confirm = () => {
    if (address) remove.mutate(address.id, { onSuccess: onClose });
  };

  const error = errorText(remove.error);

  return (
    <Sheet open={!!address} onClose={onClose} title="Remove this address?" description="Lune won't be able to pay it anymore.">
      {shown && (
        <div className="grid grid-cols-1 gap-3">
          <div className="flex items-center justify-between gap-3 rounded-xl border border-line bg-surface-2 px-3.5 py-3">
            <span className="min-w-0 truncate text-sm font-medium">{contactName}</span>
            <AddressText address={shown.address} variant="short" className="shrink-0" />
          </div>
          {error && (
            <Callout tone="danger" title="Couldn't remove it">
              {error}
            </Callout>
          )}
          <div className="grid grid-cols-1 gap-1.5">
            <Button variant="danger" size="lg" block loading={remove.isPending} icon={<Trash2 className="size-4" />} onClick={confirm}>
              {remove.isPending ? 'Removing…' : 'Remove address'}
            </Button>
            <Button variant="ghost" block onClick={onClose} disabled={remove.isPending}>
              Keep it
            </Button>
          </div>
        </div>
      )}
    </Sheet>
  );
}
