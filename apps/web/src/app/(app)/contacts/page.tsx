import { Plus } from "lucide-react";
import type { Metadata } from "next";
import { ContactsList } from "@/components/contacts/contacts-list";
import { ButtonLink } from "@/components/ui/button";
import { InfoPopover } from "@/components/ui/info-popover";
import { Screen, ScreenHeader } from "@/components/ui/screen";

export const metadata: Metadata = { title: "Contacts" };

export default function ContactsPage() {
  return (
    <Screen>
      <ScreenHeader
        title="Contacts"
        aside={
          <>
            <InfoPopover label="About contacts">Lune only pays people you saved.</InfoPopover>
            <ButtonLink href="/contacts/new" variant="secondary" size="sm" className="ml-auto">
              <Plus className="size-4" aria-hidden />
              Add
            </ButtonLink>
          </>
        }
      />
      <ContactsList />
    </Screen>
  );
}
