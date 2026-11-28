import type { Metadata } from "next";
import { Suspense } from "react";
import { NewContact } from "@/components/contacts/new-contact-form";
import { Screen, ScreenHeader } from "@/components/ui/screen";
import { Skeleton } from "@/components/ui/skeleton";

export const metadata: Metadata = { title: "New contact" };

export default function NewContactPage() {
  return (
    <Screen>
      <ScreenHeader title="New contact" back="/contacts" subtitle="Saved contacts are the only people Lune can pay." />
      <Suspense fallback={<Skeleton className="h-72 rounded-card" />}>
        <NewContact />
      </Suspense>
    </Screen>
  );
}
