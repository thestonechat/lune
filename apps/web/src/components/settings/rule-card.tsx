"use client";

import { CircleCheck, CircleMinus, CircleX, Clock, ExternalLink, Pause } from "lucide-react";
import { useSetRuleStatus } from "@/hooks/use-rules";
import type { Rule, RuleRun } from "@/lib/api/types";
import { ruleSummary } from "@/lib/describe";
import { formatAmountsIn, formatRelative } from "@/lib/format";
import { cn } from "@/components/ui/cn";
import { Toggle } from "@/components/ui/toggle";

const runIcons: Record<RuleRun["status"], { Icon: typeof CircleCheck; className: string; label: string }> = {
  ok: { Icon: CircleCheck, className: "text-ok", label: "Done" },
  skipped: { Icon: CircleMinus, className: "text-muted", label: "Skipped" },
  failed: { Icon: CircleX, className: "text-danger", label: "Failed" },
};

function schedule(rule: Rule) {
  if (rule.status === "paused") return { Icon: Pause, text: "Paused" };
  if (rule.status === "pending_approval") return { Icon: Clock, text: "Starts once you approve it" };
  if (rule.status === "ended") return { Icon: Clock, text: "Finished" };
  return { Icon: Clock, text: rule.nextRunAt ? `Next run ${formatRelative(rule.nextRunAt)}` : "Waiting for its trigger" };
}

function RunRow({ run }: { run: RuleRun }) {
  const { Icon, className, label } = runIcons[run.status];
  return (
    <li className="flex min-h-11 items-center gap-2.5">
      <Icon className={cn("size-4 shrink-0", className)} aria-label={label} />
      <span className="min-w-0 flex-1 py-1.5">
        <span className="block truncate text-[14px]">{formatAmountsIn(run.summary)}</span>
        <span className="block text-[13px] text-muted">{formatRelative(run.at)}</span>
      </span>
      {run.explorerUrl && (
        <a
          href={run.explorerUrl}
          target="_blank"
          rel="noreferrer"
          aria-label="View on Solana Explorer"
          className="-my-2 -mr-2 inline-flex size-11 shrink-0 items-center justify-center rounded-full text-accent hover:bg-accent-soft"
        >
          <ExternalLink className="size-4" aria-hidden />
        </a>
      )}
    </li>
  );
}

export function RuleCard({ rule, runs }: { rule: Rule; runs: RuleRun[] }) {
  const setStatus = useSetRuleStatus();
  const next = schedule(rule);
  const canToggle = rule.status === "active" || rule.status === "paused";
  return (
    <article className="rounded-card border border-line bg-surface p-4">
      <div className="flex items-start gap-3">
        <div className="min-w-0 flex-1">
          <h2 className="text-[16px] font-medium">{rule.name}</h2>
          <p className="mt-1 text-[14px] text-muted text-pretty">{ruleSummary(rule)}</p>
        </div>
        {canToggle && (
          <Toggle
            checked={rule.status === "active"}
            onChange={(on) => setStatus.mutate({ id: rule.id, action: on ? "resume" : "pause" })}
            label={`${rule.status === "active" ? "Pause" : "Resume"} ${rule.name}`}
            disabled={setStatus.isPending}
          />
        )}
      </div>

      <p className={cn("mt-3 flex items-center gap-2 text-[14px]", rule.status === "active" ? "text-ink" : "text-muted")}>
        <next.Icon className="size-4 shrink-0 text-muted" aria-hidden />
        {next.text}
      </p>

      {!!runs.length && (
        <div className="mt-3 border-t border-line pt-3">
          <p className="text-[13px] text-muted">Last runs · {rule.runCount} so far</p>
          <ul className="mt-1">
            {runs.slice(0, 3).map((run) => (
              <RunRow key={run.id} run={run} />
            ))}
          </ul>
        </div>
      )}
    </article>
  );
}
