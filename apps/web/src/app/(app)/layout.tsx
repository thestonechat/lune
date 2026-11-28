import { OnboardingGate } from "@/components/shell/onboarding-gate";
import { PageTransition } from "@/components/shell/page-transition";
import { StatusBarScrim } from "@/components/shell/status-bar-scrim";
import { TabBar } from "@/components/shell/tab-bar";

export default function AppLayout({ children }: LayoutProps<"/">) {
  return (
    <>
      <OnboardingGate>
        <PageTransition>{children}</PageTransition>
      </OnboardingGate>
      <StatusBarScrim />
      <TabBar />
    </>
  );
}
