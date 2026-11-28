-- Which request filed an approval: `<agent run>:<tool call>` for what the AI asks through its tools.
-- The same call arriving again (a retried tool call, a run taken over by another driver) gets that approval back
-- instead of filing a second one.
alter table public.approvals add column request_key text;
create unique index approvals_request_key on public.approvals (user_id, request_key) where request_key is not null;
