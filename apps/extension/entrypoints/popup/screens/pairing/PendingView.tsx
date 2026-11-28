import type { PairingCreated } from '@lune/core/contracts';
import { useCopy } from '@lune/ui/wallet';
import { Check, Copy, Timer } from 'lucide-react';
import { AnimatePresence, motion } from 'motion/react';
import { useEffect, useState } from 'react';
import { QrCode } from '@/components/ui/QrCode';
import { formatCountdown } from '@/lib/format';
import { fast } from '@/lib/motion';

function useNow(intervalMs = 1000): number {
  const [now, setNow] = useState(Date.now);
  useEffect(() => {
    const id = setInterval(() => setNow(Date.now()), intervalMs);
    return () => clearInterval(id);
  }, [intervalMs]);
  return now;
}

function CopyLink({ url }: { url: string }) {
  const { copied, copy } = useCopy(1400);
  return (
    <div className="flex w-full min-w-0 items-center gap-1.5 rounded-xl border border-line bg-surface-2 py-1 pr-1 pl-3">
      <span className="min-w-0 flex-1 truncate font-mono text-[11px] text-muted" title={url}>
        {url}
      </span>
      <button
        type="button"
        onClick={() => void copy(url)}
        aria-label={copied ? 'Link copied' : 'Copy pairing link'}
        className="grid size-8 shrink-0 place-items-center rounded-lg text-muted transition-transform hover:bg-surface hover:text-ink active:scale-90 motion-reduce:active:scale-100 [&_svg]:size-3.5"
      >
        <AnimatePresence mode="popLayout" initial={false}>
          <motion.span key={copied ? 'done' : 'copy'} initial={{ opacity: 0, scale: 0.5 }} animate={{ opacity: 1, scale: 1 }} exit={{ opacity: 0, scale: 0.5, transition: fast }}>
            {copied ? <Check className="text-ok" /> : <Copy />}
          </motion.span>
        </AnimatePresence>
      </button>
    </div>
  );
}

/** QR + link + live expiry while waiting for the phone to scan. */
export function PendingView({ created }: { created: PairingCreated }) {
  const now = useNow();
  const left = Date.parse(created.expiresAt) - now;

  return (
    <div className="grid grid-cols-1 justify-items-center gap-4 text-center">
      <div className="grid grid-cols-1 gap-1">
        <h2 className="font-display text-[28px] leading-tight text-balance">Scan with your iPhone camera</h2>
        <p className="text-[13px] text-muted">Your phone gets its own passkey.</p>
      </div>

      {/* Forced day theme: phone cameras need dark-on-light, whatever the popup theme. */}
      <div data-theme="light" className="rounded-[20px] border border-line bg-bg p-3 shadow-[0_8px_30px_-12px_rgb(0_0_0/0.45)]">
        <QrCode value={created.url} label="Pairing QR code" className="size-[200px]" />
      </div>

      <CopyLink url={created.url} />

      <div className="flex w-full items-center justify-between gap-3 text-[13px]">
        <p role="status" className="flex min-w-0 items-center gap-2 text-muted">
          <span className="relative flex size-2 shrink-0" aria-hidden>
            <span className="absolute inline-flex size-full animate-ping rounded-full bg-accent opacity-60" />
            <span className="relative inline-flex size-2 rounded-full bg-accent" />
          </span>
          Waiting for your phone…
        </p>
        <p className="flex shrink-0 items-center gap-1.5 text-muted">
          <Timer className="size-4" aria-hidden />
          <span className="sr-only">Code expires in</span>
          <span className="font-mono tabular text-ink">{formatCountdown(left)}</span>
        </p>
      </div>
    </div>
  );
}
