"use client";

import { Check, Laptop, Loader, Smartphone } from "lucide-react";
import type { ReactNode } from "react";
import { ButtonLink } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { cn } from "@/components/ui/cn";
import { ListGroup, ListRow } from "@/components/ui/list";
import { DeviceLink } from "./device-link";
import { PairHeading } from "./pair-shell";

/** Passkey made on the phone; the browser now owner-signs `add_signer` (we poll). */
export function PairWaiting({ browser: label }: { browser: string | null }) {
  const browser = label ?? "your browser";
  return (
    <div className="flex-1 pt-10 pb-6" role="status" aria-live="polite">
      <DeviceLink state="linking" browser={label ?? "Your browser"} />
      <PairHeading title="Waiting for your browser to confirm…">
        Approve it in {browser}.
      </PairHeading>
      <Card className="mt-8 divide-y divide-line">
        <Progress done icon={<Check className="size-4" aria-hidden />} title="Passkey created on this iPhone" />
        <Progress active icon={<Loader className="size-4 animate-orbit" aria-hidden />} title="Your browser signs to add it" />
      </Card>
    </div>
  );
}

function Progress({ icon, title, subtitle, done, active }: { icon: ReactNode; title: string; subtitle?: string; done?: boolean; active?: boolean }) {
  return (
    <div className="flex items-center gap-3 px-4 py-3.5">
      <span className={cn("inline-flex size-7 shrink-0 items-center justify-center rounded-full", done ? "bg-ok/15 text-ok" : active ? "bg-accent-soft text-accent" : "bg-surface-2 text-muted")}>{icon}</span>
      <div className="min-w-0">
        <p className="text-[15px] font-medium leading-snug">
          {title}
          <span className="sr-only">{done ? " — done" : active ? " — in progress" : ""}</span>
        </p>
        {subtitle && <p className="mt-0.5 text-[13px] text-muted">{subtitle}</p>}
      </div>
    </div>
  );
}

const ownerIcon = (Icon: typeof Laptop) => (
  <span className="inline-flex size-10 items-center justify-center rounded-full bg-accent-soft text-accent">
    <Icon className="size-5" aria-hidden />
  </span>
);

/** On-chain: the phone's passkey is now a second owner signer. */
export function PairCompleted({ browser: label }: { browser: string | null }) {
  const browser = label ?? "Your browser";
  return (
    <>
      <div className="flex-1 pt-10 pb-6" role="status">
        <DeviceLink state="linked" browser={browser} />
        <PairHeading title="This iPhone is now an owner of your wallet">Either device can approve.</PairHeading>
        <ListGroup className="mt-8">
          <ListRow leading={ownerIcon(Smartphone)} title="This iPhone" subtitle="Face ID passkey · just added" />
          <ListRow leading={ownerIcon(Laptop)} title={browser} subtitle="Browser key" />
        </ListGroup>
      </div>
      <div className="pb-2">
        <ButtonLink href="/" replace variant="accent" size="lg" block>
          Open Lune
        </ButtonLink>
      </div>
    </>
  );
}
