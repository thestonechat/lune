"use client";

import { Ellipsis, Gauge, Repeat } from "lucide-react";
import { useState } from "react";
import { useAllowance } from "@/hooks/use-allowance";
import { useRules } from "@/hooks/use-rules";
import { formatRelative, toNumber } from "@/lib/format";
import { Avatar } from "@/components/ui/avatar";
import { cn } from "@/components/ui/cn";
import { ListGroup, ListRow } from "@/components/ui/list";
import { press } from "@/components/ui/motion";
import { Sheet } from "@/components/ui/sheet";

function DailyLimitRow({ onNavigate }: { onNavigate: () => void }) {
  const { data: allowance } = useAllowance();
  const perDay = allowance === undefined ? "…" : allowance ? `${toNumber(allowance.periodLimit, allowance.token)} ${allowance.token.symbol} a day` : "Not set";
  return (
    <ListRow
      href="/ask/allowance"
      onClick={onNavigate}
      leading={
        <Avatar tone="accent">
          <Gauge className="size-[45%]" aria-hidden />
        </Avatar>
      }
      title="Daily limit"
      subtitle={perDay}
    />
  );
}

function AutomationsRow({ onNavigate }: { onNavigate: () => void }) {
  const { data: rules } = useRules();
  const active = rules?.filter((r) => r.status === "active") ?? [];
  const next = active.filter((r) => r.nextRunAt).sort((a, b) => Date.parse(a.nextRunAt!) - Date.parse(b.nextRunAt!))[0];
  return (
    <ListRow
      href="/ask/automations"
      onClick={onNavigate}
      leading={
        <Avatar tone="accent">
          <Repeat className="size-[45%]" aria-hidden />
        </Avatar>
      }
      title={rules ? `${active.length} ${active.length === 1 ? "rule" : "rules"} running` : "Automations"}
      subtitle={!rules ? "…" : next?.nextRunAt ? `${next.name} · next ${formatRelative(next.nextRunAt)}` : "Nothing scheduled"}
    />
  );
}

/** Ask Lune's header button: what the agent may do on its own (daily limit, automations). */
export function AgentMenu() {
  const [open, setOpen] = useState(false);
  return (
    <>
      <button
        type="button"
        onClick={() => setOpen(true)}
        aria-label="Lune's limits and automations"
        aria-haspopup="dialog"
        className={cn("-mr-2.5 inline-flex size-11 shrink-0 items-center justify-center rounded-full text-ink transition-[background-color,transform] duration-150 hover:bg-surface-2", press)}
      >
        <Ellipsis className="size-6" aria-hidden />
      </button>
      <Sheet open={open} onClose={() => setOpen(false)} title="Your agent">
        <p className="-mt-2 mb-4 text-[15px] text-muted text-pretty">What Lune can do on its own.</p>
        <ListGroup className="mb-2">
          {/* Leaving for a sub-screen closes the sheet, so Back lands on the chat. */}
          <DailyLimitRow onNavigate={() => setOpen(false)} />
          <AutomationsRow onNavigate={() => setOpen(false)} />
        </ListGroup>
      </Sheet>
    </>
  );
}
