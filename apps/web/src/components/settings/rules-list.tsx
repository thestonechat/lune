"use client";

import { Repeat } from "lucide-react";
import { useRuleRuns, useRules } from "@/hooks/use-rules";
import { ButtonLink } from "@/components/ui/button";
import { EmptyState } from "@/components/ui/empty-state";
import { LuneMark } from "@/components/ui/lune-mark";
import { Skeleton } from "@/components/ui/skeleton";
import { RuleCard } from "./rule-card";

const EXAMPLE = "DCA $10 into SOL daily";
/** `q` sends the complete example; `draft` only prefills the composer. */
const askHref = `/ask?q=${encodeURIComponent(EXAMPLE)}`;
const draftHref = `/ask?draft=${encodeURIComponent(EXAMPLE)}`;

export function RulesList() {
  const { data: rules, isPending } = useRules();
  const { data: runs } = useRuleRuns();

  if (isPending)
    return (
      <div className="space-y-4" aria-busy="true">
        <Skeleton className="h-48 rounded-card" />
        <Skeleton className="h-40 rounded-card" />
      </div>
    );

  if (!rules?.length)
    return (
      <EmptyState
        icon={Repeat}
        title="No automations yet"
        action={
          <ButtonLink href={askHref} variant="accent" block>
            <LuneMark className="size-5" />
            Ask Lune: “{EXAMPLE}”
          </ButtonLink>
        }
      >
        Tell Lune what to do on a schedule. You approve it once.
      </EmptyState>
    );

  return (
    <div className="space-y-4">
      {rules.map((rule) => (
        <RuleCard key={rule.id} rule={rule} runs={runs?.filter((r) => r.ruleId === rule.id) ?? []} />
      ))}
      <ButtonLink href={draftHref} variant="ghost" block>
        <LuneMark className="size-5" />
        Ask Lune for a new rule
      </ButtonLink>
    </div>
  );
}
