import { OnboardingGate } from "@/components/shell/onboarding-gate";
import { PageTransition } from "@/components/shell/page-transition";
import { TabBar } from "@/components/shell/tab-bar";

export default function AppLayout({ children }: LayoutProps<"/">) {
  return (
    <>
      <OnboardingGate>
        <PageTransition>{children}</PageTransition>
      </OnboardingGate>
      <TabBar />
    </>
  );
}
