import type { ActivityItem } from '@lune/core/contracts';
import { AnimatePresence, motion } from 'motion/react';
import { useId, useState } from 'react';
import { cn } from '@/components/ui/cn';
import { formatRelativeTime } from '@/lib/format';
import { fast, spring } from '@/lib/motion';
import { ActivityDetails } from './ActivityDetails';
import { describeActivity } from './activityMeta';
import { BlockedHero } from './BlockedHero';
import { useBaseMint } from '@/hooks/useAllowance';

/** One feed item (PWA row: title, "subtitle · time", amount). Tapping discloses the details inline. */
export function ActivityRow({ item }: { item: ActivityItem }) {
  const [open, setOpen] = useState(false);
  const detailsId = useId();
  const view = describeActivity(item, useBaseMint());
  const failed = item.type !== 'blocked' && item.status === 'failed';

  return (
    <div className={cn(item.type === 'blocked' && 'bg-danger/6')}>
      <button
        type="button"
        aria-expanded={open}
        aria-controls={detailsId}
        onClick={() => setOpen((o) => !o)}
        className="flex min-h-16 w-full items-center gap-3 px-3.5 py-3 text-left transition-colors hover:bg-surface-2/60 active:bg-surface-2"
      >
        <span aria-hidden className={cn('flex size-9 shrink-0 items-center justify-center rounded-full [&_svg]:size-[17px]', view.tile)}>
          {view.icon}
        </span>
        <span className="min-w-0 flex-1">
          <span className="block truncate text-sm leading-5 font-medium text-ink">{view.title}</span>
          <span className="block truncate text-[13px] leading-5 text-muted">
            {view.subtitle} · {formatRelativeTime(item.at)}
          </span>
        </span>
        {failed ? (
          <span className="shrink-0 text-[13px] font-medium text-danger">Failed</span>
        ) : (
          view.amount && <span className={cn('max-w-[45%] shrink-0 truncate font-mono text-[13px] font-medium tabular', view.amount.className)}>{view.amount.text}</span>
        )}
      </button>

      <div id={detailsId}>
        <AnimatePresence initial={false}>
          {open && (
            <motion.div key="details" initial={{ opacity: 0, y: -4 }} animate={{ opacity: 1, y: 0, transition: spring }} exit={{ opacity: 0, transition: fast }} className="px-3.5 pb-3.5">
              {item.type === 'blocked' ? <BlockedHero item={item} /> : <ActivityDetails item={item} />}
            </motion.div>
          )}
        </AnimatePresence>
      </div>
    </div>
  );
}
