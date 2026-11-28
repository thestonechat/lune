import type { Metadata } from "next";
import { AllowanceScreen } from "@/components/settings/allowance-screen";
import { Screen, ScreenHeader } from "@/components/ui/screen";

export const metadata: Metadata = { title: "Daily limit" };

export default function AllowancePage() {
  return (
    <Screen>
      <ScreenHeader title="Daily limit" back="/ask" />
      <AllowanceScreen />
    </Screen>
  );
}
