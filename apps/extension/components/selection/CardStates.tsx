import { Check } from 'lucide-react';
import { Button } from '@/components/ui/Button';
import { Callout } from '@/components/ui/Callout';
import { SuccessCheck } from '@/components/ui/SuccessCheck';
import { AddressSummary } from './AddressSummary';

/** The selection is exactly a saved contact address — nothing to do. */
export function KnownState({ name, address, pageUrl, onClose }: { name: string; address: string; pageUrl: string; onClose: () => void }) {
  return (
    <div className="grid gap-3">
      <p role="status" className="flex items-center gap-2.5 text-[15px] leading-5 font-medium">
        <span className="grid size-7 shrink-0 place-items-center rounded-full bg-ok/12 text-ok" aria-hidden>
          <Check className="size-4" />
        </span>
        <span className="min-w-0 [overflow-wrap:anywhere]">Already saved as {name}</span>
      </p>
      <AddressSummary address={address} pageUrl={pageUrl} />
      <Button block onClick={onClose} data-autofocus>
        Done
      </Button>
    </div>
  );
}

/** The one "it worked" moment: confirmed with your password and saved. The card closes itself shortly after. */
export function SavedState({ name }: { name: string }) {
  return (
    <div role="status" className="grid justify-items-center gap-2 pt-1 pb-2 text-center">
      <SuccessCheck className="size-12" />
      <p className="font-display text-[24px] leading-8">Saved.</p>
      <p className="max-w-[260px] text-[13px] leading-5 text-muted">
        Lune can now pay <span className="font-medium text-ink [overflow-wrap:anywhere]">{name}</span>.
      </p>
    </div>
  );
}

export function FailedState({ message, onRetry, onClose }: { message: string; onRetry: () => void; onClose: () => void }) {
  return (
    <div className="grid gap-3">
      <Callout tone="danger" title="Couldn't save this address">
        {message}
      </Callout>
      <div className="flex gap-2">
        <Button variant="ghost" onClick={onClose}>
          Close
        </Button>
        <Button className="flex-1" onClick={onRetry} data-autofocus>
          Try again
        </Button>
      </div>
    </div>
  );
}
