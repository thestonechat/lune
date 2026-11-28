"use client";

import { Laptop, Link2, QrCode, Smartphone } from "lucide-react";
import { useHydrated } from "@/hooks/use-hydrated";
import { useMe } from "@/hooks/use-me";
import type { WalletSigner } from "@/lib/api/types";
import { formatRelative } from "@/lib/format";
import { Avatar } from "@/components/ui/avatar";
import { SectionTitle } from "@/components/ui/card";
import { ListGroup, ListRow } from "@/components/ui/list";
import { Skeleton } from "@/components/ui/skeleton";

const kinds: Partial<Record<WalletSigner["kind"], { Icon: typeof Laptop; what: string; label: string }>> = {
  owner_passkey: { Icon: Smartphone, what: "Face ID passkey", label: "Phone" },
  owner_device: { Icon: Laptop, what: "Browser extension key", label: "Browser extension" },
};

const stateText: Partial<Record<WalletSigner["state"], string>> = { pending_add: "being added", pending_remove: "being removed", failed: "couldn’t be added" };

/** Owner devices. Each one holds its own key on the smart account. */
export function DevicesSection() {
  const { data } = useMe();
  const me = useHydrated() ? data : undefined;
  return (
    <section>
      <SectionTitle>Devices that can approve</SectionTitle>
      {me ? (
        <ListGroup>
          {me.signers.map((s) => {
            // Owner keys only: the AI key is shown as the allowance.
            const kind = kinds[s.kind];
            if (!kind || s.state === "removed") return null;
            const { Icon, what, label } = kind;
            return (
              <ListRow
                key={s.id}
                leading={
                  <Avatar tone="muted">
                    <Icon className="size-[45%] text-ink" aria-hidden />
                  </Avatar>
                }
                title={s.label ?? label}
                subtitle={`${what} · ${stateText[s.state] ?? `added ${formatRelative(s.createdAt)}`}`}
              />
            );
          })}
          <ListRow
            href="/link"
            leading={
              <Avatar tone="accent">
                <Link2 className="size-[45%]" aria-hidden />
              </Avatar>
            }
            title="Link a device"
            subtitle="Enter the code a new phone or browser shows"
          />
          <div className="flex gap-3 px-4 py-3.5 text-[14px] leading-snug text-muted">
            <QrCode className="mt-0.5 size-5 shrink-0 text-accent" aria-hidden />
            <p className="text-pretty">
              Add a device by scanning a QR code from the Lune extension.
            </p>
          </div>
        </ListGroup>
      ) : (
        <Skeleton className="h-36 rounded-card" />
      )}
    </section>
  );
}
