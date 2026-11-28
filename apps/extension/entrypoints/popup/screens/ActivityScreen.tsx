import type { ActivityItem } from '@lune/core/contracts';
import { useQuery } from '@tanstack/react-query';
import { History, ShieldCheck, Sparkles } from 'lucide-react';
import { useMemo, useState, type ReactNode } from 'react';
import { Callout } from '@/components/ui/Callout';
import { Eyebrow } from '@/components/ui/Eyebrow';
import { EmptyState } from '@/components/ui/EmptyState';
import { ScreenHeader } from '@/components/ui/ScreenHeader';
import { ActivityList, ActivityListSkeleton } from '@/components/wallet/ActivityList';
import { groupByDay } from '@/components/wallet/displayFormat';
import { api } from '@/lib/api/client';
import { queries } from '@/lib/queries';
import { useRouter } from '../router';
import { ActivityFilter, type ActivityFilterValue } from './activity/ActivityFilter';

const MATCHES: Record<ActivityFilterValue, (item: ActivityItem) => boolean> = {
  all: () => true,
  ai: (item) => item.signer === 'ai_agent',
  blocked: (item) => item.type === 'blocked',
};

const EMPTY: Record<ActivityFilterValue, { icon: ReactNode; title: string; body: string }> = {
  all: { icon: <History />, title: 'Nothing here yet', body: 'Payments, swaps and rule runs show up here.' },
  ai: { icon: <Sparkles />, title: 'Nothing from Lune yet', body: 'Payments Lune makes on its own show up here.' },
  blocked: { icon: <ShieldCheck />, title: 'Nothing blocked', body: 'Anything Lune is stopped from sending shows up here.' },
};

export function ActivityScreen() {
  const back = useRouter((s) => s.back);
  const [filter, setFilter] = useState<ActivityFilterValue>('all');
  const activity = useQuery(queries.activity(api));
  const items = activity.data?.items;

  const groups = useMemo(() => groupByDay((items ?? []).filter(MATCHES[filter])), [items, filter]);
  const empty = EMPTY[filter];

  return (
    <>
      <ScreenHeader title="Activity" onBack={back} />
      <div className="px-4 pb-3">
        <ActivityFilter value={filter} onChange={setFilter} />
      </div>
      <div className="scrollbar-thin flex-1 overflow-y-auto px-4 pb-6">
        {activity.isError ? (
          <Callout tone="danger" title="Couldn't load activity">
            {activity.error.message}
          </Callout>
        ) : activity.isPending ? (
          <ActivityListSkeleton rows={5} />
        ) : groups.length === 0 ? (
          <EmptyState icon={empty.icon} title={empty.title}>
            {empty.body}
          </EmptyState>
        ) : (
          <div key={filter} className="grid grid-cols-1 gap-5">
            {groups.map((group) => (
              <section key={group.label}>
                <Eyebrow className="mb-2 block px-1">{group.label}</Eyebrow>
                <ActivityList items={group.items} label={group.label} />
              </section>
            ))}
          </div>
        )}
      </div>
    </>
  );
}
