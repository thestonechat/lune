import type { ActivityItem } from '@lune/core/contracts';
import { motion } from 'motion/react';
import { Skeleton } from '@/components/ui/Skeleton';
import { fadeUp, stagger } from '@/lib/motion';
import { ActivityRow } from './ActivityRow';

const LIST = 'overflow-hidden rounded-card border border-line bg-surface divide-y divide-line';

/** Grouped card of feed rows with a subtle staggered entrance. */
export function ActivityList({ items, label }: { items: ActivityItem[]; label: string }) {
  return (
    <motion.ul aria-label={label} variants={stagger} initial="hidden" animate="show" className={LIST}>
      {items.map((item) => (
        <motion.li key={item.id} variants={fadeUp}>
          <ActivityRow item={item} />
        </motion.li>
      ))}
    </motion.ul>
  );
}

export function ActivityListSkeleton({ rows = 4 }: { rows?: number }) {
  return (
    <div className={LIST} aria-hidden>
      {Array.from({ length: rows }, (_, i) => (
        <div key={i} className="flex items-center gap-3 px-3.5 py-3">
          <Skeleton className="size-9 rounded-full" />
          <div className="grid flex-1 gap-1.5">
            <Skeleton className="h-3.5 w-3/5" />
            <Skeleton className="h-3 w-2/5" />
          </div>
          <Skeleton className="h-3.5 w-14" />
        </div>
      ))}
    </div>
  );
}
