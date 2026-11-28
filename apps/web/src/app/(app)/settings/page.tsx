import type { Metadata } from "next";
import { SettingsScreen } from "@/components/settings/settings-screen";
import { Screen } from "@/components/ui/screen";

export const metadata: Metadata = { title: "You" };

export default function SettingsPage() {
  return (
    <Screen>
      <SettingsScreen />
    </Screen>
  );
}
