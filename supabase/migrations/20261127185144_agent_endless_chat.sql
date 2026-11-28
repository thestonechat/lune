-- Ask Lune as one endless chat (packages/agent): one conversation per user, a compacted model transcript, voice messages.
--
--   * conversations.main — the user's one conversation. Everything a user sends goes there; it is created on first
--     use, and the partial unique index makes that get-or-create safe under concurrent requests.
--   * conversations.summary / compacted_through — context management for a chat that never ends. When the prompt
--     grows past a threshold, the oldest transcript rows are folded into `summary` (kept in the system prompt) and
--     the model stops reading agent_messages with id <= compacted_through. Both change in one UPDATE.
--     Nothing is deleted, and agent_events is never compacted: the UI still shows the whole history.
--   * agent_audio — the recording behind a voice message (user_message.voice.audioId), so it can be replayed.

alter table public.conversations
  add column main boolean not null default false,
  add column summary text,
  add column compacted_through bigint not null default 0;

-- Users who already chatted keep the conversation they used last.
update public.conversations c
set main = true
where c.id = (
  select latest.id from public.conversations latest
  where latest.user_id = c.user_id
  order by latest.last_active_at desc, latest.id
  limit 1
);

create unique index conversations_main_key on public.conversations (user_id) where main;

create table public.agent_audio (
  id           uuid primary key default gen_random_uuid(),
  user_id      uuid not null references public.users (id) on delete cascade,
  mime_type    text not null,                                  -- audio/webm (Chrome), audio/mp4 (iOS Safari), …
  duration_ms  integer not null check (duration_ms >= 0),
  bytes        bytea not null check (octet_length(bytes) <= 2097152),   -- 2 MB: a recording, not a file store
  transcript   text not null,
  created_at   timestamptz not null default now()
);

alter table public.agent_audio enable row level security;
revoke all on public.agent_audio from anon, authenticated;
