"use client";

import { UserRoundX } from "lucide-react";
import { useAllowance } from "@/hooks/use-allowance";
import { isAwaitingConfirmation, useContact } from "@/hooks/use-contacts";
import { useRouteParam } from "@/hooks/use-route-param";
import type { Allowance, Contact } from "@/lib/api/types";
import { explorerAddressUrl, toNumber } from "@/lib/format";
import { AddressText } from "@/components/ui/address";
import { Avatar } from "@/components/ui/avatar";
import { ButtonLink } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { DetailList, DetailRow } from "@/components/ui/detail-list";
import { EmptyState } from "@/components/ui/empty-state";
import { ExplorerLink } from "@/components/ui/explorer-link";
import { LuneMark } from "@/components/ui/lune-mark";
import { BackButton, Screen } from "@/components/ui/screen";
import { primaryAddress, sourceLabel } from "./source";
import { ContactPayments } from "./contact-payments";
import { ContactSkeleton } from "./contact-skeleton";

const formatDate = (iso: string) => new Date(iso).toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric" });

/** Confirmed = Lune may pay them without asking, within the agent's daily limit. */
const payCopy = (contact: Contact, a: Allowance | null | undefined) =>
  isAwaitingConfirmation(contact)
    ? `Waiting for your Face ID. Lune can't pay ${contact.name} until you confirm.`
    : a
      ? `Lune can pay ${contact.name} without asking, up to ${toNumber(a.periodLimit, a.token)} ${a.token.symbol} a day.`
      : `Lune can pay ${contact.name} without asking, within its daily limit.`;

function ContactView({ contact }: { contact: Contact }) {
  const { data: allowance } = useAllowance();
  const primary = primaryAddress(contact);
  return (
    <>
      <div className="flex flex-col items-center pt-2 pb-6 text-center">
        <Avatar name={contact.name} size={88} />
        <h1 className="mt-4 font-display text-[40px] leading-none tracking-[-0.015em]">{contact.name}</h1>
      </div>

      <div className="space-y-4">
        <div className="flex gap-3 rounded-card border border-accent/20 bg-gradient-to-b from-accent-soft to-surface p-4">
          <LuneMark className="mt-0.5 size-5 shrink-0 text-accent" />
          <p className="text-[14px] leading-snug text-pretty">{payCopy(contact, allowance)}</p>
        </div>

        {contact.addresses.map((a) => (
          <Card key={a.id} className="p-4">
            {a.label && <p className="mb-2 text-[14px] text-muted">{a.label}</p>}
            <AddressText address={a.address} full copyable className="w-full justify-between text-[15px] leading-relaxed" />
            <ExplorerLink href={explorerAddressUrl(a.address)} className="mt-1" />
          </Card>
        ))}

        <Card>
          <DetailList>
            {primary && <DetailRow label="Source">{sourceLabel(primary)}</DetailRow>}
            <DetailRow label="Saved">{formatDate(contact.createdAt)}</DetailRow>
            {!!contact.aliases.length && (
              <DetailRow label="Also known as">
                <span className="flex flex-wrap justify-end gap-1.5">
                  {contact.aliases.map((alias) => (
                    <span key={alias} className="rounded-full bg-surface-2 px-2.5 py-0.5 text-[14px]">
                      {alias}
                    </span>
                  ))}
                </span>
              </DetailRow>
            )}
          </DetailList>
        </Card>

        <ContactPayments contactId={contact.id} />

        {/* Clear of the raised Ask Lune tab once scrolled to the end. */}
        <ButtonLink href={`/ask?draft=${encodeURIComponent(`Send ${contact.name} `)}`} variant="accent" size="lg" block className="mb-8">
          <LuneMark className="size-6" />
          Ask Lune to pay {contact.name}
        </ButtonLink>
      </div>
    </>
  );
}

export function ContactDetail() {
  const id = useRouteParam("id");
  const { data: contact, isPending } = useContact(id);
  return (
    <Screen>
      <div className="flex min-h-11 items-center pt-2">
        <BackButton fallback="/contacts" />
      </div>
      {isPending ? (
        <ContactSkeleton />
      ) : contact ? (
        <ContactView contact={contact} />
      ) : (
        <EmptyState icon={UserRoundX} title="Contact not found" action={<ButtonLink href="/contacts" variant="secondary" block>All contacts</ButtonLink>}>
          It may have been removed.
        </EmptyState>
      )}
    </Screen>
  );
}
