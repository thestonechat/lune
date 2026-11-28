import { Suspense } from "react";
import { ContactDetail } from "@/components/contacts/contact-detail";
import { ContactSkeleton } from "@/components/contacts/contact-skeleton";
import { Screen } from "@/components/ui/screen";

export default function ContactPage({ params }: PageProps<"/contacts/[id]">) {
  return (
    <Suspense
      fallback={
        <Screen>
          <div className="min-h-11 pt-2" />
          <ContactSkeleton />
        </Screen>
      }
    >
      <ContactDetail params={params} />
    </Suspense>
  );
}
