import { BalanceHero } from "@/components/home/balance-hero";
import { HomeCards } from "@/components/home/home-cards";
import { PendingApprovals } from "@/components/home/pending-approvals";
import { RecentActivity } from "@/components/home/recent-activity";
import { TokenList } from "@/components/home/token-list";
import { AddToHomeHint } from "@/components/shell/add-to-home-hint";
import { PullToRefresh } from "@/components/shell/pull-to-refresh";
import { Screen } from "@/components/ui/screen";
import { Lockup } from "@/components/ui/lune-mark";
import { HomeActions } from "@/components/wallet/home-actions";

export default function HomePage() {
  return (
    <Screen>
      <PullToRefresh />
      <header className="flex min-h-11 items-center justify-between gap-3 pt-2">
        <Lockup className="text-[34px]" />
        <AddToHomeHint />
      </header>
      <BalanceHero />
      <div className="mb-7">
        <HomeActions />
      </div>
      <HomeCards>
        <PendingApprovals />
        <TokenList />
        <RecentActivity />
      </HomeCards>
    </Screen>
  );
}
