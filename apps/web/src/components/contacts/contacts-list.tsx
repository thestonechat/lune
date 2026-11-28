"use client";

import { Search, Users } from "lucide-react";
import { useDeferredValue, useState } from "react";
import { isAwaitingConfirmation, useContacts } from "@/hooks/use-contacts";
import type { Contact } from "@/lib/api/types";
import { shortAddress } from "@/lib/format";
import { Avatar } from "@/components/ui/avatar";
import { Button, ButtonLink } from "@/components/ui/button";
import { EmptyState } from "@/components/ui/empty-state";
import { inputClass } from "@/components/ui/field";
import { ListGroup, ListRow } from "@/components/ui/list";
import { Skeleton } from "@/components/ui/skeleton";
import { useEntrance } from "@/components/ui/stagger";
import { primaryAddress, sourceLabel } from "./source";

const matches = (c: Contact, q: string) =>
  [c.name, ...c.aliases, ...c.addresses.map((a) => a.address)].some((v) => v.toLowerCase().includes(q));

function ContactRow({ contact }: { contact: Contact }) {
  const addr = primaryAddress(contact);
  return (
    <ListRow
      href={`/contacts/${contact.id}`}
      leading={<Avatar name={contact.name} />}
      title={contact.name}
      subtitle={
        addr && (
          <>
            <span className="block truncate font-mono text-[13px] tracking-tight">{shortAddress(addr.address)}</span>
            {isAwaitingConfirmation(contact) ? (
              <span className="mt-0.5 block truncate text-[12px] text-warn">Waiting for your Face ID</span>
            ) : (
              addr.source === "extension" && <span className="mt-0.5 block truncate text-[12px]">{sourceLabel(addr)}</span>
            )}
          </>
        )
      }
    />
  );
}

export function ContactsList() {
  const { data: contacts, isPending, isError, refetch } = useContacts();
  const [query, setQuery] = useState("");
  const q = useDeferredValue(query.trim().toLowerCase());
  const shown = contacts?.filter((c) => !q || matches(c, q)) ?? [];
  const entrance = useEntrance("contacts", shown.length > 0);

  return (
    <div className="space-y-4">
      {!!contacts?.length && (
        <div className="relative">
          <label htmlFor="contact-search" className="sr-only">
            Search contacts
          </label>
          <Search className="pointer-events-none absolute top-1/2 left-4 size-[18px] -translate-y-1/2 text-muted" aria-hidden />
          <input
            id="contact-search"
            type="search"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Search name or address"
            autoComplete="off"
            className={`${inputClass()} pl-11`}
          />
        </div>
      )}

      {isPending ? (
        <Skeleton className="h-72 rounded-card" />
      ) : isError ? (
        <EmptyState icon={Users} title="Couldn’t load contacts" action={<Button onClick={() => void refetch()} variant="secondary" block>Try again</Button>} />
      ) : !contacts.length ? (
        <EmptyState icon={Users} title="No contacts yet" action={<ButtonLink href="/contacts/new" block>Add a contact</ButtonLink>}>
          Save someone’s address so Lune can pay them.
        </EmptyState>
      ) : shown.length ? (
        <ListGroup className={entrance}>
          {shown.map((c) => (
            <ContactRow key={c.id} contact={c} />
          ))}
        </ListGroup>
      ) : (
        <EmptyState icon={Search} title="No one matches" className="py-8">
          Nothing for “{query.trim()}”.
        </EmptyState>
      )}
    </div>
  );
}
