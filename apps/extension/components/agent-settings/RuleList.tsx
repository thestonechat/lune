import type { Rule } from '@lune/core/contracts';
import { Card } from '@lune/ui/chat';
import { Clock, Pause, Repeat } from 'lucide-react';
import { Button } from '@/components/ui/Button';
import { Callout } from '@/components/ui/Callout';
import { EmptyState } from '@/components/ui/EmptyState';
import { Skeleton } from '@/components/ui/Skeleton';
import { useRules, useSetRuleStatus } from '@/hooks/useRules';
import { formatRelativeTime } from '@/lib/format';
import { ruleSummary } from './ruleSummary';

function schedule(rule: Rule): string {
  if (rule.status === 'paused') return 'Paused';
  if (rule.status === 'pending_approval') return 'Starts once you approve it';
  if (rule.status === 'ended') return 'Finished';
  return rule.nextRunAt ? `Next run ${formatRelativeTime(rule.nextRunAt)}` : 'Waiting for its trigger';
}

function RuleRow({ rule }: { rule: Rule }) {
  const setStatus = useSetRuleStatus();
  const canToggle = rule.status === 'active' || rule.status === 'paused';
  const Icon = rule.status === 'paused' ? Pause : Clock;
  return (
    <li className="flex min-w-0 items-start gap-3 bg-surface px-3.5 py-3">
      <div className="min-w-0 flex-1">
        <p className="truncate text-[14px] font-medium">{rule.name}</p>
        <p className="mt-0.5 text-[13px] text-pretty text-muted">{ruleSummary(rule)}</p>
        <p className="mt-1.5 flex items-center gap-1.5 text-[12px] text-muted">
          <Icon aria-hidden className="size-3.5 shrink-0" />
          {schedule(rule)}
        </p>
      </div>
      {canToggle && (
        <Button
          variant="secondary"
          size="sm"
          className="shrink-0"
          disabled={setStatus.isPending}
          aria-label={`${rule.status === 'active' ? 'Pause' : 'Resume'} ${rule.name}`}
          onClick={() => setStatus.mutate({ id: rule.id, action: rule.status === 'active' ? 'pause' : 'resume' })}
        >
          {rule.status === 'active' ? 'Pause' : 'Resume'}
        </Button>
      )}
    </li>
  );
}

/** The agent's automations: what each does and when it runs next, with pause / resume. */
export function RuleList() {
  const rules = useRules();
  if (rules.isPending) return <Skeleton className="h-[88px] w-full rounded-card" />;
  if (rules.isError) return <Callout tone="danger" title="Couldn't load automations">{rules.error.message}</Callout>;
  if (!rules.data.length) {
    return (
      <Card className="p-0">
        <EmptyState icon={<Repeat />} title="No automations yet">
          Ask Lune to set one up, like “buy $10 of SOL every week”. You approve each one before it starts.
        </EmptyState>
      </Card>
    );
  }
  return (
    <ul aria-label="Automations" className="grid grid-cols-1 gap-px overflow-hidden rounded-card border border-line bg-line">
      {rules.data.map((rule) => (
        <RuleRow key={rule.id} rule={rule} />
      ))}
    </ul>
  );
}
