import type { Contact } from '@lune/core/contracts';
import { ChevronRight } from 'lucide-react';
import { AddressText } from '@/components/ui/AddressText';
import { cn } from '@/components/ui/cn';
import { Skeleton } from '@/components/ui/Skeleton';
import { ContactAvatar } from '@/components/wallet/ContactAvatar';
import { ALLOWLIST_STATUS, contactState } from './allowlistStatus';

export function ContactRow({ contact, onOpen }: { contact: Contact; onOpen: () => void }) {
  const [first, ...rest] = contact.addresses;
  const state = contactState(contact.addresses.map((a) => a.allowlist));
  const status = state && ALLOWLIST_STATUS[state];
  return (
    <button
      type="button"
      onClick={onOpen}
      className="flex min-h-14 w-full items-center gap-3 px-3.5 py-3 text-left transition-[background-color,transform] duration-150 hover:bg-surface-2 active:scale-[0.985] motion-reduce:active:scale-100"
    >
      <ContactAvatar name={contact.name} />
      <span className="grid min-w-0 flex-1 grid-cols-1 gap-0.5">
        <span className="truncate text-sm font-medium text-ink">{contact.name}</span>
        <span className="flex min-w-0 items-center gap-1.5 text-[13px] text-muted">
          {first ? <AddressText address={first.address} variant="short" className="shrink-0" /> : 'No address'}
          {rest.length > 0 && <span className="shrink-0">+{rest.length} more</span>}
          {status && <span className={cn('truncate', state === 'failed' && 'text-danger')}>· {status}</span>}
        </span>
      </span>
      <ChevronRight className="size-4 shrink-0 text-muted" aria-hidden />
    </button>
  );
}

export function ContactRowSkeleton() {
  return (
    <div className="flex min-h-14 items-center gap-3 px-3.5 py-3">
      <Skeleton className="size-9 rounded-full" />
      <div className="grid flex-1 grid-cols-1 gap-1.5">
        <Skeleton className="h-3.5 w-24" />
        <Skeleton className="h-3 w-32" />
      </div>
    </div>
  );
}
