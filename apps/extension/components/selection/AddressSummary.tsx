import { Globe } from 'lucide-react';
import { AddressText } from '@/components/ui/AddressText';

const hostOf = (url: string) => (URL.canParse(url) ? new URL(url).host : '');

/** The address being saved (full, edges emphasized) and the page it came from. */
export function AddressSummary({ address, pageUrl }: { address: string; pageUrl: string }) {
  const host = hostOf(pageUrl);
  return (
    <div className="grid gap-1.5 rounded-xl border border-line bg-surface-2 px-3 py-2.5">
      <AddressText address={address} />
      {host && (
        <p className="flex min-w-0 items-center gap-1.5 text-[12px] leading-4 text-muted">
          <Globe className="size-3.5 shrink-0" aria-hidden />
          <span className="truncate">From {host}</span>
        </p>
      )}
    </div>
  );
}
