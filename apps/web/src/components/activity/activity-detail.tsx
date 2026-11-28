import { ChevronRight, ScanFace } from "lucide-react";
import Link from "next/link";
import type { ActivityItem } from "@/lib/api/types";
import { counterpartyName, describeActivity } from "@/lib/describe";
import { formatDateTime, formatDelta } from "@/lib/format";
import { SignedAmount } from "@/components/money/signed-amount";
import { AddressText } from "@/components/ui/address";
import { LuneAvatar } from "@/components/ui/avatar";
import { Card } from "@/components/ui/card";
import { DetailList, DetailRow } from "@/components/ui/detail-list";
import { ExplorerLink } from "@/components/ui/explorer-link";
import { StatusPill, type PillTone } from "@/components/ui/status-pill";
import { ActivityIcon } from "./activity-icon";
import { useBaseMint } from "@/hooks/use-allowance";

type Settled = Exclude<ActivityItem, { type: "blocked" }>;

/** No pill for "confirmed": a receipt is obviously done. */
const status: Record<ActivityItem["status"], { tone: PillTone; label: string } | null> = {
  confirmed: null,
  pending: { tone: "warn", label: "Pending" },
  failed: { tone: "danger", label: "Failed" },
};

function SignedBy({ item }: { item: Settled }) {
  if (item.signer === "ai_agent")
    return (
      <span className="inline-flex items-center gap-2">
        <LuneAvatar size={22} />
        Lune, within its daily limit
      </span>
    );
  if (item.signer === "owner")
    return (
      <span className="inline-flex items-center gap-2">
        <ScanFace className="size-4 text-accent" aria-hidden />
        You, with Face ID
      </span>
    );
  if (item.signer === "external") return <>{item.type === "payment" ? `${counterpartyName(item.counterparty)} (incoming)` : "Someone else"}</>;
  return <>Lune server</>;
}

/** Receipt for a payment, swap or rule run. */
export function ActivityDetail({ item }: { item: Settled }) {
  const view = describeActivity(item, useBaseMint());
  const [main, ...rest] = view.changes;
  const pill = status[item.status];

  return (
    <div>
      <section className="flex flex-col items-center pt-4 pb-7 text-center">
        <ActivityIcon tone={view.tone} size={56} />
        <h1 className="mt-4 font-display text-[30px] leading-tight text-balance">{view.title}</h1>
        {main && <SignedAmount change={main} size="hero" className="mt-3" />}
        {rest.map((c) => (
          <p key={c.token.mint} className="mt-2 font-mono text-[15px] text-muted tabular-nums">
            {formatDelta(c)}
          </p>
        ))}
        {pill && (
          <div className="mt-4 flex items-center gap-2">
            <StatusPill tone={pill.tone}>{pill.label}</StatusPill>
          </div>
        )}
      </section>

      <Card>
        <DetailList>
          {item.type === "payment" && (
            <DetailRow label={item.direction === "outgoing" ? "To" : "From"} stacked>
              <span className="flex items-center justify-between gap-3">
                <span className="font-medium">{counterpartyName(item.counterparty)}</span>
                <AddressText address={item.counterparty.address} copyable className="text-muted" />
              </span>
            </DetailRow>
          )}
          {item.type === "payment" && item.memo && <DetailRow label="Memo">{item.memo}</DetailRow>}
          {item.type === "rule_run" && (
            <DetailRow label="Rule">
              <Link href="/ask/automations" className="-my-2 inline-flex min-h-11 items-center gap-1 font-medium text-accent">
                {item.rule.name}
                <ChevronRight className="size-4" aria-hidden />
              </Link>
            </DetailRow>
          )}
          <DetailRow label="Signed by">
            <SignedBy item={item} />
          </DetailRow>
          <DetailRow label="When">{formatDateTime(item.at)}</DetailRow>
          {item.explorerUrl && (
            <DetailRow label="Transaction">
              <ExplorerLink href={item.explorerUrl} signature={item.signature} />
            </DetailRow>
          )}
        </DetailList>
      </Card>
    </div>
  );
}
