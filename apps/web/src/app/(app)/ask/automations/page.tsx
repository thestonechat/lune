import type { Metadata } from "next";
import { RulesList } from "@/components/settings/rules-list";
import { Screen, ScreenHeader } from "@/components/ui/screen";

export const metadata: Metadata = { title: "Automations" };

export default function AutomationsPage() {
  return (
    <Screen>
      <ScreenHeader title="Automations" back="/ask" subtitle="Lune runs these on its own, within its daily limit." />
      <RulesList />
    </Screen>
  );
}
