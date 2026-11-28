import { useCopy } from '@lune/ui/wallet';
import { Check, Copy } from 'lucide-react';
import { AnimatePresence, motion } from 'motion/react';
import { addressParts } from '@/lib/address';
import { fast } from '@/lib/motion';
import { cn } from './cn';

interface AddressTextProps {
  address: string;
  /** full = whole address with emphasized edges (verification); short = "7w9w…gTA6". */
  variant?: 'full' | 'short';
  /** Highlight the middle — used when it is the part that differs from a lookalike. */
  emphasizeMiddle?: boolean;
  copyable?: boolean;
  className?: string;
}

/** Addresses in Geist Mono with the first/last characters emphasized — the parts people actually compare. */
export function AddressText({ address, variant = 'full', emphasizeMiddle = false, copyable = false, className }: AddressTextProps) {
  const { head, middle, tail } = addressParts(address);
  const { copied, copy } = useCopy(1400);

  return (
    <span className={cn('inline-flex min-w-0 items-start gap-1.5 font-mono text-[13px] leading-5', className)}>
      <span className="min-w-0 [overflow-wrap:anywhere]" aria-label={address}>
        <span className="font-semibold text-ink">{head}</span>
        {variant === 'full' ? (
          <span className={emphasizeMiddle ? 'rounded-sm bg-danger/15 text-danger' : 'text-muted'}>{middle}</span>
        ) : (
          <span className="text-muted">…</span>
        )}
        <span className="font-semibold text-ink">{tail}</span>
      </span>
      {copyable && (
        <button
          type="button"
          onClick={() => void copy(address)}
          aria-label={copied ? 'Copied' : 'Copy address'}
          className="-m-1 grid shrink-0 rounded-md p-1 text-muted transition-transform hover:text-ink active:scale-90 motion-reduce:active:scale-100 [&_svg]:size-3.5"
        >
          <AnimatePresence mode="popLayout" initial={false}>
            <motion.span key={copied ? 'done' : 'copy'} initial={{ opacity: 0, scale: 0.5 }} animate={{ opacity: 1, scale: 1 }} exit={{ opacity: 0, scale: 0.5, transition: fast }}>
              {copied ? <Check className="text-ok" /> : <Copy />}
            </motion.span>
          </AnimatePresence>
        </button>
      )}
    </span>
  );
}
