import { formatJoinCode } from '@lune/core/contracts';
import { Timer } from 'lucide-react';
import { Card } from '@lune/ui/chat';
import { QrCode } from '@/components/ui/QrCode';
import type { JoinStarted } from '@/lib/background/join';
import { formatCountdown, shortAddress } from '@/lib/format';
import { StepLayout } from '../StepLayout';

interface JoinWaitingProps {
  join: JoinStarted;
  /** Milliseconds until the code expires. */
  left: number;
}

/** The code (QR for a phone, typed on a computer) while an owner device decides. */
export function JoinWaiting({ join, left }: JoinWaitingProps) {
  return (
    <StepLayout>
      <div className="grid justify-items-center gap-4 pt-1 text-center">
        <h2 className="font-display text-[28px] leading-tight">Approve on your other device</h2>

        <figure className="grid justify-items-center gap-2">
          {/* Forced day theme: phone cameras need dark-on-light, whatever the popup theme. */}
          <div data-theme="light" className="rounded-[20px] border border-line bg-bg p-2.5 shadow-[0_8px_30px_-12px_rgb(0_0_0/0.45)]">
            <QrCode value={join.url} label="Join QR code" className="size-[164px]" />
          </div>
          <figcaption className="text-[12px] text-muted">Scan with your phone's camera</figcaption>
        </figure>

        <div className="grid gap-1">
          <p className="font-mono text-[26px] leading-tight font-medium tracking-[0.12em] text-ink">{formatJoinCode(join.code)}</p>
          <p className="mx-auto max-w-[34ch] text-[12px] text-muted">Or enter this code in Lune on another computer: Settings → Add a device</p>
        </div>

        <Card className="flex w-full items-center justify-between gap-3">
          <span className="text-[13px] text-muted">This browser's key</span>
          <span className="font-mono text-[13px] text-ink" title={join.publicKey}>
            {shortAddress(join.publicKey, 6)}
          </span>
        </Card>

        <div className="flex w-full items-center justify-between text-[13px]">
          <p role="status" className="flex items-center gap-2 text-muted">
            <span className="relative flex size-2" aria-hidden>
              <span className="absolute inline-flex size-full animate-ping rounded-full bg-accent opacity-60" />
              <span className="relative inline-flex size-2 rounded-full bg-accent" />
            </span>
            Waiting for approval…
          </p>
          <p className="flex items-center gap-1.5 text-muted">
            <Timer className="size-4" aria-hidden />
            <span className="sr-only">Code expires in</span>
            <span className="font-mono tabular text-ink">{formatCountdown(left)}</span>
          </p>
        </div>
      </div>
    </StepLayout>
  );
}
