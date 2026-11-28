import { Clock } from "lucide-react";
import type { Approval } from "@/lib/api/types";
import { formatCountdown } from "@/hooks/use-countdown";
import { Card } from "@/components/ui/card";
import { cn } from "@/components/ui/cn";
import { DetailList, DetailRow } from "@/components/ui/detail-list";

const sources: Record<Approval["requestedVia"], string> = {
  chat: "Chat with Lune",
  siri: "Siri",
  extension: "Browser extension",
  web: "This app",
  merchant: "A merchant checkout",
  system: "Lune",
};

/** Why the owner is being asked, where it came from, and how long it stays open. */
export function ApprovalContext({ approval, msLeft }: { approval: Approval; msLeft: number }) {
  const soon = msLeft < 60_000;
  return (
    <Card>
      <DetailList>
        {approval.reason && (
          <DetailRow label="Why you're asked" stacked>
            <span className="leading-relaxed text-pretty">{approval.reason}</span>
          </DetailRow>
        )}
        <DetailRow label="Requested via">{sources[approval.requestedVia]}</DetailRow>
        <DetailRow label="Expires in">
          <span className={cn("inline-flex items-center gap-1.5 font-mono text-[14px] tabular-nums", soon && "text-warn")}>
            <Clock className="size-3.5" aria-hidden />
            {msLeft > 0 ? formatCountdown(msLeft) : "expired"}
          </span>
        </DetailRow>
      </DetailList>
    </Card>
  );
}
