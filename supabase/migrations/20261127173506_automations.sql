-- Automation rules: things the AI does on a schedule (DCA, price trigger, recurring payment).
--
-- A rule exists once an owner confirmed its `create_rule` approval. After that every run is signed by the AI key,
-- so the on-chain allowance caps what all rules together can spend. A run is recorded once per due period:
-- (rule_id, period_key) is unique, so a retried cron pass cannot run the same period twice.

create type public.rule_status as enum ('pending_approval', 'active', 'paused', 'ended');
create type public.rule_run_status as enum ('ok', 'skipped', 'failed');

create table public.automation_rules (
  id           uuid primary key default gen_random_uuid(),
  user_id      uuid not null references public.users (id) on delete cascade,
  wallet_id    uuid not null references public.wallets (id) on delete cascade,
  name         text not null check (char_length(name) between 1 and 80),
  status       public.rule_status not null default 'pending_approval',
  params       jsonb not null,                                                -- zod: ruleParamsSchema (@lune/core/contracts)
  approval_id  uuid references public.approvals (id) on delete set null,      -- the owner approval that created it
  next_run_at  timestamptz,                                                   -- null = nothing scheduled (paused, ended, or waiting for a price)
  last_run_at  timestamptz,
  run_count    integer not null default 0 check (run_count >= 0),
  created_at   timestamptz not null default now(),
  updated_at   timestamptz not null default now()
);
create index automation_rules_user_idx on public.automation_rules (user_id, created_at desc);
create index automation_rules_due_idx on public.automation_rules (next_run_at) where status = 'active';

create table public.automation_runs (
  id              uuid primary key default gen_random_uuid(),
  rule_id         uuid not null references public.automation_rules (id) on delete cascade,
  user_id         uuid not null references public.users (id) on delete cascade,
  period_key      text not null,                                              -- the due period this run was for, e.g. its start time
  status          public.rule_run_status not null,                            -- skipped = nothing to do (price not reached, allowance used up)
  summary         text not null,                                              -- "Bought 10 tUSD of SOL"
  transaction_id  uuid references public.transactions (id) on delete set null,
  created_at      timestamptz not null default now(),
  unique (rule_id, period_key)
);
create index automation_runs_user_idx on public.automation_runs (user_id, created_at desc);

create trigger automation_rules_set_updated_at before update on public.automation_rules
  for each row execute function public.set_updated_at();

alter table public.automation_rules enable row level security;
alter table public.automation_runs enable row level security;
revoke all on public.automation_rules, public.automation_runs from anon, authenticated;
