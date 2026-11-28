import { Repeat } from "lucide-react";
import { cn, formatTime } from "./format";

/** Where a rule (e.g. the morning brief) started a turn on its own: a quiet centred label instead of a user bubble. */
export function RuleLabel({ name, at, className }: { name: string; at: string; className?: string }) {
  return (
    <p className={cn("flex items-center justify-center gap-1.5 px-4 text-[12px] text-muted", className)}>
      <Repeat className="size-3.5 shrink-0" aria-hidden />
      <span className="truncate">{name}</span>
      <span aria-hidden>·</span>
      <time dateTime={at} className="shrink-0 tabular-nums">
        {formatTime(at)}
      </time>
    </p>
  );
}
