"use client";

import { useActivity } from "@/hooks/use-activity";
import { ActivityRow } from "@/components/activity/activity-row";
import { SectionTitle } from "@/components/ui/card";
import { ListGroup } from "@/components/ui/list";
import { Skeleton } from "@/components/ui/skeleton";

/** Payments to and from one contact. */
export function ContactPayments({ contactId }: { contactId: string }) {
  const { data: items } = useActivity();
  const payments = items?.filter((i) => i.type === "payment" && i.counterparty.contactId === contactId).slice(0, 5);
  return (
    <section>
      <SectionTitle>Recent payments</SectionTitle>
      {!payments ? (
        <Skeleton className="h-32 rounded-card" />
      ) : payments.length ? (
        <ListGroup>
          {payments.map((item) => (
            <ActivityRow key={item.id} item={item} />
          ))}
        </ListGroup>
      ) : (
        <p className="rounded-card border border-dashed border-line px-4 py-5 text-center text-[14px] text-muted">No payments yet.</p>
      )}
    </section>
  );
}
