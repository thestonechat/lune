import { Fresh } from "@/components/ui/fresh";
import type { Metadata } from "next";
import { OnboardingFlow } from "@/components/onboarding/onboarding-flow";

export const metadata: Metadata = { title: "Welcome" };

/** First run: create the wallet with Face ID and set the AI allowance. */
export default function WelcomePage() {
  return (
    <Fresh>
      <OnboardingFlow />
    </Fresh>
  );
}
