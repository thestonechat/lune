-- Agent runtime (packages/agent): streaming chat on serverless.
--
--   * agent_events — the client-facing event log of a conversation (user messages, text deltas, tool activity,
--     widgets, run start/end). Clients tail it by `seq`, so a reconnect catches up from stored state. A user
--     message is written here the moment it arrives, also mid-run: it is the durable queue the run loop drains
--     at its next safe point (after a tool batch, before the next model call).
--   * agent_messages.event_seq — which user_message event a transcript row came from = the delivery cursor.
--   * agent_runs driver lease — one server instance drives a run at a time; a stale heartbeat lets another take
--     over (crash / serverless timeout). interrupt_requested_at is the user's stop button, readable by any instance.

alter type public.agent_run_status add value if not exists 'interrupted';

alter table public.agent_runs
  add column driver_id uuid,
  add column heartbeat_at timestamptz,
  add column interrupt_requested_at timestamptz;

-- At most one live run per conversation: "start a run or join the active one" cannot race into two loops.
create unique index agent_runs_one_running on public.agent_runs (conversation_id) where status = 'running';

alter table public.agent_messages add column event_seq bigint;
create unique index agent_messages_event_seq_key on public.agent_messages (conversation_id, event_seq)
  where event_seq is not null;

create table public.agent_events (
  conversation_id    uuid not null references public.conversations (id) on delete cascade,
  seq                bigint not null check (seq > 0),            -- gapless per conversation, assigned as max + 1
  run_id             uuid references public.agent_runs (id) on delete cascade,
  type               text not null,
  payload            jsonb not null,                              -- the event body minus `type` (zod: @lune/agent events.ts)
  client_request_id  text,                                        -- user_message only: a retried send maps to the same event
  created_at         timestamptz not null default now(),
  primary key (conversation_id, seq)
);
create unique index agent_events_client_request_key on public.agent_events (conversation_id, client_request_id)
  where client_request_id is not null;

alter table public.agent_events enable row level security;
revoke all on public.agent_events from anon, authenticated;
