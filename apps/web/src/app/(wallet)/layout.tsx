import { OnboardingGate } from "@/components/shell/onboarding-gate";

/** Full-screen money flows (Send, Swap, Receive): signed-in like the tabs, but no tab bar under the keypad. */
export default function WalletLayout({ children }: LayoutProps<"/">) {
  return <OnboardingGate>{children}</OnboardingGate>;
}
