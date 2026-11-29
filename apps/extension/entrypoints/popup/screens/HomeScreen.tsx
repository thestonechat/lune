import { ActionRow } from '@lune/ui/wallet';
import { useQuery } from '@tanstack/react-query';
import { ArrowRight, History } from 'lucide-react';
import { Button } from '@/components/ui/Button';
import { EmptyState } from '@/components/ui/EmptyState';
import { ActivityList, ActivityListSkeleton } from '@/components/wallet/ActivityList';
import { api } from '@/lib/api/client';
import { pendingOnly, queries } from '@/lib/queries';
import { useRouter } from '../router';
import { BalanceSection } from './home/BalanceSection';
import { HomeHeader } from './home/HomeHeader';
import { HomeNav } from './home/HomeNav';
import { PendingBanner } from './home/PendingBanner';

const RECENT = 5;

export function HomeScreen() {
  const push = useRouter((s) => s.push);
  const wallet = useQuery(queries.wallet(api));
  const pending = useQuery({ ...queries.approvals(api), select: pendingOnly });
  const activity = useQuery(queries.activity(api));
  const pendingList = pending.data ?? [];
  const recent = activity.data?.items.slice(0, RECENT) ?? [];

  return (
    <>
      <HomeHeader />
      <div className="scrollbar-thin flex-1 overflow-y-auto px-4 pb-6">
        <div className="grid grid-cols-1 gap-4">
          <BalanceSection portfolio={wallet.data?.portfolio} actions={<ActionRow compact onAction={(action) => push({ name: action })} />} />
          {/* A failed refresh keeps the last balance on screen (App shows "Can't reach Lune" when there is none). */}
          {wallet.isError && (
            <p role="status" className="-mt-2 px-1 text-[12px] text-muted">
              Couldn't refresh. Showing your last balance.
            </p>
          )}

          <div aria-live="polite">
            <PendingBanner pending={pendingList} />
          </div>

          <section aria-labelledby="recent-label">
            <div className="mb-2 flex items-center justify-between px-1">
              <h2 id="recent-label" className="text-[15px] font-medium">
                Recent activity
              </h2>
              {recent.length > 0 && (
                <Button variant="ghost" size="sm" className="-mr-2" onClick={() => push({ name: 'activity' })}>
                  See all <ArrowRight aria-hidden className="size-3.5" />
                </Button>
              )}
            </div>
            {activity.isPending ? (
              <ActivityListSkeleton />
            ) : recent.length ? (
              <ActivityList items={recent} label="Recent activity" />
            ) : (
              <EmptyState icon={<History />} title="Nothing here yet">
                Payments, swaps and rule runs show up here.
              </EmptyState>
            )}
          </section>
        </div>
      </div>
      <HomeNav pendingCount={pendingList.length} />
    </>
  );
}
