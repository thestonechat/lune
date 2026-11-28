import type { ContactAddress } from '@lune/core/contracts';
import { Trash2 } from 'lucide-react';
import { AddressText } from '@/components/ui/AddressText';
import { Button } from '@/components/ui/Button';
import { Card } from '@lune/ui/chat';
import { ExternalLink } from '@/components/ui/ExternalLink';
import { ALLOWLIST_STATUS } from './allowlistStatus';
import { sourceLabel } from './source';

/** One saved address: verify it in full and see where it came from. A failed save glows red instead of wearing a pill. */
export function ContactAddressCard({ address, onRemove }: { address: ContactAddress; onRemove: () => void }) {
  const busy = address.allowlist === 'pending_add' || address.allowlist === 'pending_remove';
  const failed = address.allowlist === 'failed';
  const status = failed ? "Couldn't be saved. Lune can't pay it." : ALLOWLIST_STATUS[address.allowlist];
  const source = sourceLabel(address);

  return (
    <Card glow={failed ? 'danger' : undefined} className="grid grid-cols-1 gap-3">
      <div className="grid min-w-0 grid-cols-1 gap-1">
        {address.label && <span className="text-[13px] font-medium break-words text-ink">{address.label}</span>}
        <AddressText address={address.address} copyable />
      </div>

      <div className="flex items-end justify-between gap-3">
        <p className="grid min-w-0 grid-cols-1 gap-0.5 text-[13px] text-muted">
          <span className="break-words">{address.sourceUrl ? <ExternalLink href={address.sourceUrl}>{source}</ExternalLink> : source}</span>
          {status && <span className={failed ? 'text-danger' : undefined}>{status}</span>}
        </p>
        <Button variant="danger" size="sm" icon={<Trash2 className="size-3.5" />} onClick={onRemove} disabled={busy} className="shrink-0">
          Remove
        </Button>
      </div>
    </Card>
  );
}
