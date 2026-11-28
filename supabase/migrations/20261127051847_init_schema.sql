-- Lune — initial schema
--
-- Principles
--   * Only the server talks to the database (service role). RLS is enabled on every table with NO policies,
--     so anon/authenticated keys can read/write nothing. Clients go through our API.
--   * Live updates use Realtime BROADCAST (server publishes to unguessable topics: approval:<id>, user:<token>,
--     booking:<id>), not postgres_changes — the latter can't deliver through deny-all RLS. Polling is the fallback.
--   * The chain is the source of truth for funds, limits and allowlists. Rows that mirror on-chain state carry
--     an `onchain_state` + the tx signature that put them there.
--   * Token amounts are integers in base units (numeric(20,0) fits SPL u64) + a token_id. Never floats.
--   * Every state machine is a Postgres enum → exact TypeScript unions from `supabase gen types`.
--   * Secrets are never stored in plaintext: session tokens are SHA-256 hashed, the per-user AI key is
--     encrypted by the app (AES-GCM, key in env) before it reaches the DB.

-- ─────────────────────────────────────────────────────────────────────────────
-- Helpers
-- ─────────────────────────────────────────────────────────────────────────────

create or replace function public.set_updated_at() returns trigger
language plpgsql as $$
begin
  new.updated_at := now();
  return new;
end $$;

-- Base58 Solana pubkey (32 bytes → 32–44 chars) and tx signature (64 bytes → 64–88 chars)
create domain public.solana_address as text
  check (value ~ '^[1-9A-HJ-NP-Za-km-z]{32,44}$');
create domain public.solana_signature as text
  check (value ~ '^[1-9A-HJ-NP-Za-km-z]{64,88}$');
create domain public.token_amount as numeric(20, 0)
  check (value >= 0);

-- ─────────────────────────────────────────────────────────────────────────────
-- Enums
-- ─────────────────────────────────────────────────────────────────────────────

create type public.network as enum ('devnet', 'mainnet');
create type public.wallet_program as enum ('swig', 'squads');
create type public.wallet_status as enum ('pending', 'active', 'closed');          -- pending = address derived, not created on-chain yet
create type public.signer_kind as enum ('owner_passkey', 'owner_device', 'ai_agent', 'recovery');
create type public.onchain_state as enum ('pending_add', 'active', 'pending_remove', 'removed', 'failed');
create type public.session_kind as enum ('web', 'siri', 'extension');
create type public.request_source as enum ('siri', 'chat', 'extension', 'web', 'merchant', 'system');
create type public.webauthn_purpose as enum ('register', 'login', 'approve', 'add_device');
create type public.contact_kind as enum ('person', 'business', 'merchant');
create type public.address_source as enum ('extension', 'manual', 'qr', 'merchant', 'contact_share', 'seed');
create type public.approval_kind as enum (
  'payment', 'add_contact_address', 'remove_contact_address', 'update_allowance', 'add_signer', 'remove_signer'
);
create type public.approval_status as enum ('pending', 'approved', 'rejected', 'expired', 'executed', 'failed');
create type public.tx_kind as enum (
  'transfer', 'merchant_payment', 'faucet_grant', 'account_create', 'signer_change', 'allowlist_change', 'allowance_change'
);
create type public.tx_direction as enum ('outgoing', 'incoming', 'internal');
create type public.tx_status as enum ('building', 'submitted', 'confirmed', 'finalized', 'failed', 'dropped');
create type public.tx_signer as enum ('ai_agent', 'owner', 'server', 'external');
create type public.agent_run_status as enum ('running', 'completed', 'awaiting_user', 'awaiting_approval', 'failed');
create type public.message_role as enum ('system', 'user', 'assistant', 'tool');
create type public.payment_request_status as enum ('open', 'paid', 'expired', 'cancelled');
create type public.slot_status as enum ('available', 'held', 'booked', 'closed');
create type public.booking_status as enum ('pending_payment', 'confirmed', 'cancelled', 'expired');

-- ─────────────────────────────────────────────────────────────────────────────
-- Tokens
-- ─────────────────────────────────────────────────────────────────────────────

create table public.tokens (
  id          uuid primary key default gen_random_uuid(),
  network     public.network not null,
  mint        public.solana_address not null,
  symbol      text not null,
  name        text not null,
  decimals    smallint not null check (decimals between 0 and 18),
  is_default  boolean not null default false,       -- the token the AI means by "dollars"
  created_at  timestamptz not null default now(),
  unique (network, mint)
);
create unique index tokens_one_default_per_network on public.tokens (network) where is_default;

-- ─────────────────────────────────────────────────────────────────────────────
-- Users, passkeys, sessions
-- ─────────────────────────────────────────────────────────────────────────────

create table public.users (
  id                 uuid primary key default gen_random_uuid(),
  display_name       text not null check (length(display_name) between 1 and 64),
  handle             text unique check (handle ~ '^[a-z0-9_]{3,24}$'),     -- pay @handle (future)
  phone_e164         text unique check (phone_e164 ~ '^\+[1-9][0-9]{6,14}$'),
  phone_verified_at  timestamptz,
  email              text,                                  -- unique case-insensitively (index below)
  locale             text not null default 'en' check (locale in ('en', 'ka')),
  timezone           text not null default 'Asia/Tbilisi',
  onboarded_at       timestamptz,
  created_at         timestamptz not null default now(),
  updated_at         timestamptz not null default now()
);
create unique index users_email_lower on public.users (lower(email));

-- WebAuthn credentials. A passkey is both the login credential and (secp256r1) the on-chain owner signer.
create table public.passkeys (
  id                 uuid primary key default gen_random_uuid(),
  user_id            uuid not null references public.users (id) on delete cascade,
  credential_id      text not null unique,                 -- base64url
  public_key_cose    bytea not null,                       -- as returned by WebAuthn registration
  public_key_p256    bytea not null check (length(public_key_p256) = 33),  -- compressed secp256r1, for on-chain use
  sign_count         bigint not null default 0,
  transports         text[] not null default '{}',
  aaguid             uuid,
  backed_up          boolean not null default false,       -- synced passkey (iCloud Keychain etc.)
  device_name        text,
  created_at         timestamptz not null default now(),
  last_used_at       timestamptz,
  revoked_at         timestamptz
);
create index passkeys_user_idx on public.passkeys (user_id);

-- Short-lived WebAuthn challenges (stored server-side so a Siri-opened Safari tab works without cookies).
create table public.webauthn_challenges (
  id            uuid primary key default gen_random_uuid(),
  user_id       uuid references public.users (id) on delete cascade,   -- null during first registration
  purpose       public.webauthn_purpose not null,
  challenge     text not null unique,                                  -- base64url
  approval_id   uuid,                                                  -- FK added after approvals exists
  expires_at    timestamptz not null default now() + interval '5 minutes',
  used_at       timestamptz,
  created_at    timestamptz not null default now()
);
create index webauthn_challenges_user_idx on public.webauthn_challenges (user_id);

-- Bearer sessions for every surface. Only the SHA-256 of the token is stored.
--   web: browser cookie · siri: Shortcut key (agent-only scope) · extension: linked browser extension
create table public.sessions (
  id            uuid primary key default gen_random_uuid(),
  user_id       uuid not null references public.users (id) on delete cascade,
  kind          public.session_kind not null,
  token_hash    bytea not null unique check (length(token_hash) = 32),
  label         text,                                    -- "iPhone Safari", "Arc extension", "Siri"
  user_agent    text,
  created_at    timestamptz not null default now(),
  last_used_at  timestamptz,
  expires_at    timestamptz,                             -- null = until revoked (siri/extension)
  revoked_at    timestamptz
);
create index sessions_user_idx on public.sessions (user_id);

-- One-time codes to link the extension (QR / 6-digit) to an account.
create table public.pairing_codes (
  id            uuid primary key default gen_random_uuid(),
  user_id       uuid not null references public.users (id) on delete cascade,
  kind          public.session_kind not null check (kind <> 'web'),
  code_hash     bytea not null check (length(code_hash) = 32),
  expires_at    timestamptz not null default now() + interval '10 minutes',
  consumed_at   timestamptz,
  session_id    uuid references public.sessions (id) on delete set null,
  created_at    timestamptz not null default now()
);
-- Short codes have a small space: only unconsumed codes must be unique; app retries on conflict and prunes old rows.
create unique index pairing_codes_live_code on public.pairing_codes (code_hash) where consumed_at is null;
create index pairing_codes_user_idx on public.pairing_codes (user_id);

create table public.push_subscriptions (
  id               uuid primary key default gen_random_uuid(),
  user_id          uuid not null references public.users (id) on delete cascade,
  endpoint         text not null unique,
  p256dh           text not null,
  auth             text not null,
  user_agent       text,
  created_at       timestamptz not null default now(),
  last_success_at  timestamptz,
  failure_count    int not null default 0
);
create index push_subscriptions_user_idx on public.push_subscriptions (user_id);

-- ─────────────────────────────────────────────────────────────────────────────
-- Wallets, signers, AI allowances
-- ─────────────────────────────────────────────────────────────────────────────

create table public.wallets (
  id               uuid primary key default gen_random_uuid(),
  user_id          uuid not null references public.users (id) on delete cascade,
  network          public.network not null,
  program          public.wallet_program not null,
  account_address  public.solana_address not null,         -- smart-account config/state account (PDA)
  vault_address    public.solana_address not null,         -- where funds actually live — SEND HERE, not to a signer.
                                                           -- SPL deposits land in the vault's ATA (allowOwnerOffCurve)
  status           public.wallet_status not null default 'pending',
  create_tx_sig    public.solana_signature,
  created_at       timestamptz not null default now(),
  updated_at       timestamptz not null default now(),
  activated_at     timestamptz,
  unique (id, user_id),
  unique (network, account_address),                       -- deterministic PDAs can repeat across networks
  unique (network, vault_address),
  check (status <> 'active' or create_tx_sig is not null)
);
create unique index wallets_one_live_per_user_network on public.wallets (user_id, network) where status <> 'closed';

-- Authorities on the smart account. Owner = passkey/device (full control). AI = limited role.
create table public.wallet_signers (
  id                 uuid primary key default gen_random_uuid(),
  wallet_id          uuid not null references public.wallets (id) on delete cascade,
  kind               public.signer_kind not null,
  public_key         text not null,                       -- base58 ed25519 or hex secp256r1, as the program expects
  passkey_id         uuid references public.passkeys (id) on delete cascade,  -- passkeys are revoked, not deleted; cascade only fires on user deletion
  secret_ciphertext  bytea,                               -- ai_agent only: app-encrypted secret key
  role_index         int,                                 -- program-specific role/member index (Swig role id)
  state              public.onchain_state not null default 'pending_add',
  add_tx_sig         public.solana_signature,
  remove_tx_sig      public.solana_signature,
  created_at         timestamptz not null default now(),
  updated_at         timestamptz not null default now(),
  unique (wallet_id, public_key),
  unique (wallet_id, passkey_id),                          -- same passkey may sign for a later wallet too
  unique (id, wallet_id),
  check ((kind = 'ai_agent') = (secret_ciphertext is not null)),
  check (kind <> 'owner_passkey' or passkey_id is not null)
);
-- AI key rotation: at most one live + one incoming AI signer per wallet.
create unique index wallet_signers_one_active_ai on public.wallet_signers (wallet_id)
  where kind = 'ai_agent' and state in ('active', 'pending_remove');
create unique index wallet_signers_one_pending_ai on public.wallet_signers (wallet_id)
  where kind = 'ai_agent' and state = 'pending_add';

-- What the AI may spend. Versioned: a change inserts a new 'pending_add' row while the old one stays 'active';
-- once the chain confirms, new → 'active', old → 'removed'.
-- Remaining allowance is read FROM THE CHAIN (programs reset on fixed windows), never summed from transactions.
create table public.allowances (
  id                uuid primary key default gen_random_uuid(),
  wallet_id         uuid not null references public.wallets (id) on delete cascade,
  signer_id         uuid not null,
  token_id          uuid not null references public.tokens (id),
  period_limit      public.token_amount not null,          -- max spend per period, base units
  period_seconds    int not null default 86400 check (period_seconds > 0),
  per_tx_limit      public.token_amount,                   -- optional extra cap per payment — SERVER-enforced only
  allowlist_only    boolean not null default true,         -- AI may only pay destinations in allowance_destinations
  onchain_address   public.solana_address,                 -- Squads spending-limit PDA (Swig uses wallet_signers.role_index)
  state             public.onchain_state not null default 'pending_add',
  tx_sig            public.solana_signature,
  created_at        timestamptz not null default now(),
  updated_at        timestamptz not null default now(),
  foreign key (signer_id, wallet_id) references public.wallet_signers (id, wallet_id) on delete cascade,
  check (per_tx_limit is null or per_tx_limit <= period_limit)
);
create unique index allowances_one_active on public.allowances (signer_id, token_id)
  where state in ('active', 'pending_remove');
create unique index allowances_one_pending on public.allowances (signer_id, token_id)
  where state = 'pending_add';
create index allowances_wallet_idx on public.allowances (wallet_id);

-- ─────────────────────────────────────────────────────────────────────────────
-- Demo merchant side (restaurant booking). Lives in the same DB, conceptually a separate business.
-- ─────────────────────────────────────────────────────────────────────────────

create table public.merchants (
  id               uuid primary key default gen_random_uuid(),
  slug             text not null unique check (slug ~ '^[a-z0-9-]{2,48}$'),
  name             text not null,
  category         text not null default 'restaurant',
  description      text,
  address_line     text,
  network          public.network not null,
  wallet_address   public.solana_address not null,
  is_demo          boolean not null default true,
  created_at       timestamptz not null default now()
);

create table public.merchant_slots (
  id               uuid primary key default gen_random_uuid(),
  merchant_id      uuid not null references public.merchants (id) on delete cascade,
  starts_at        timestamptz not null,
  table_label      text not null default 'T1',
  max_party        smallint not null check (max_party > 0),
  token_id         uuid not null references public.tokens (id),
  deposit_amount   public.token_amount not null,
  status           public.slot_status not null default 'available',
  held_until       timestamptz,
  created_at       timestamptz not null default now(),
  updated_at       timestamptz not null default now(),
  unique (merchant_id, starts_at, table_label),
  unique (id, merchant_id),
  check (status <> 'held' or held_until is not null)
);
create index merchant_slots_lookup_idx on public.merchant_slots (merchant_id, starts_at) where status = 'available';

-- ─────────────────────────────────────────────────────────────────────────────
-- Contacts (the AI's on-chain allowlist is derived from these — see allowance_destinations)
-- ─────────────────────────────────────────────────────────────────────────────

create table public.contacts (
  id               uuid primary key default gen_random_uuid(),
  user_id          uuid not null references public.users (id) on delete cascade,
  kind             public.contact_kind not null default 'person',
  name             text not null check (length(name) between 1 and 64),
  aliases          text[] not null default '{}',          -- "mom", "my designer" — used by the AI to resolve names
  notes            text,
  phone_e164       text check (phone_e164 ~ '^\+[1-9][0-9]{6,14}$'),
  linked_user_id   uuid references public.users (id) on delete set null,   -- contact is also a Lune user
  merchant_id      uuid references public.merchants (id),
  created_at       timestamptz not null default now(),
  updated_at       timestamptz not null default now(),
  deleted_at       timestamptz,
  unique (id, user_id),                                    -- target for contact_addresses composite FK
  check (kind <> 'merchant' or merchant_id is not null)
);
create index contacts_user_idx on public.contacts (user_id) where deleted_at is null;

create table public.contact_addresses (
  id                 uuid primary key default gen_random_uuid(),
  contact_id         uuid not null,
  user_id            uuid not null,
  network            public.network not null,
  address            public.solana_address not null,
  label              text,
  source             public.address_source not null,
  source_url         text,                                -- where it was saved from (Slack, invoice page, …)
  source_context     text,                                -- surrounding text snippet at save time
  created_at         timestamptz not null default now(),
  updated_at         timestamptz not null default now(),
  foreign key (contact_id, user_id) references public.contacts (id, user_id) on delete cascade,
  unique (user_id, network, address)
);
create index contact_addresses_contact_idx on public.contact_addresses (contact_id);

-- On-chain destination rules belong to an AI allowance (per role × token), not to an address.
-- Every allowance version carries its full destination set.
create table public.allowance_destinations (
  id                  uuid primary key default gen_random_uuid(),
  allowance_id        uuid not null references public.allowances (id) on delete cascade,
  contact_address_id  uuid not null references public.contact_addresses (id) on delete cascade,
  destination         public.solana_address not null,      -- the key the program checks (owner address or its ATA)
  state               public.onchain_state not null default 'pending_add',
  add_tx_sig          public.solana_signature,
  remove_tx_sig       public.solana_signature,
  created_at          timestamptz not null default now(),
  updated_at          timestamptz not null default now(),
  unique (allowance_id, contact_address_id),
  unique (allowance_id, destination)
);
create index allowance_destinations_address_idx on public.allowance_destinations (contact_address_id);

-- ─────────────────────────────────────────────────────────────────────────────
-- AI agent: conversations, runs, messages
-- ─────────────────────────────────────────────────────────────────────────────

create table public.conversations (
  id               uuid primary key default gen_random_uuid(),
  user_id          uuid not null references public.users (id) on delete cascade,
  channel          public.request_source not null check (channel in ('siri', 'chat', 'extension')),
  created_at       timestamptz not null default now(),
  last_active_at   timestamptz not null default now(),
  unique (id, user_id)
);
create index conversations_recent_idx on public.conversations (user_id, channel, last_active_at desc);

-- One user utterance → one run (tool calls + final answer). Feeds stats and provider debugging.
create table public.agent_runs (
  id                  uuid primary key default gen_random_uuid(),
  conversation_id     uuid not null,
  user_id             uuid not null references public.users (id) on delete cascade,
  client_request_id   text,                                -- sent by PWA/extension; a retried request maps to the same run
  input_text          text not null,
  output_text         text,
  status              public.agent_run_status not null default 'running',
  model               text not null,
  provider            text,                                -- which OpenRouter provider actually served it
  prompt_tokens       int,
  completion_tokens   int,
  cost_usd            numeric(12, 6),
  latency_ms          int,
  injection_suspected boolean not null default false,      -- attack demo / "hack my AI" stats
  error               text,
  created_at          timestamptz not null default now(),
  completed_at        timestamptz,
  foreign key (conversation_id, user_id) references public.conversations (id, user_id) on delete cascade,
  unique (user_id, client_request_id),
  unique (id, conversation_id)
);
create index agent_runs_conversation_idx on public.agent_runs (conversation_id, created_at);
create index agent_runs_user_idx on public.agent_runs (user_id, created_at desc);

create table public.agent_messages (
  id               bigint generated always as identity primary key,
  run_id           uuid not null,
  conversation_id  uuid not null,
  role             public.message_role not null,
  content          jsonb not null,                         -- OpenAI-compatible message content
  tool_name        text,
  tool_call_id     text,
  created_at       timestamptz not null default now(),
  foreign key (run_id, conversation_id) references public.agent_runs (id, conversation_id) on delete cascade,
  check ((role = 'tool') = (tool_call_id is not null))
);
create index agent_messages_conversation_idx on public.agent_messages (conversation_id, id);
create index agent_messages_run_idx on public.agent_messages (run_id);

-- ─────────────────────────────────────────────────────────────────────────────
-- Approvals (anything that needs the owner's passkey)
-- ─────────────────────────────────────────────────────────────────────────────

-- The id doubles as the unguessable link (/approve/<uuid>, 122 random bits). Viewing needs the link;
-- approving needs a passkey assertion from the owner — that's the authentication.
create table public.approvals (
  id                     uuid primary key default gen_random_uuid(),
  user_id                uuid not null references public.users (id) on delete cascade,
  wallet_id              uuid not null,
  kind                   public.approval_kind not null,
  status                 public.approval_status not null default 'pending',
  payload                jsonb not null,                   -- zod-validated per kind in @lune/core
  reason                 text,                             -- "over daily limit", "new recipient"
  requested_via          public.request_source not null,
  agent_run_id           uuid references public.agent_runs (id) on delete set null,
  tx_message             bytea,                            -- serialized message the owner signs, if prebuilt
  expires_at             timestamptz not null default now() + interval '15 minutes',
  decided_at             timestamptz,
  decided_by_passkey_id  uuid references public.passkeys (id) on delete set null,
  error                  text,
  created_at             timestamptz not null default now(),
  updated_at             timestamptz not null default now(),
  foreign key (wallet_id, user_id) references public.wallets (id, user_id) on delete cascade,
  check ((status = 'pending') = (decided_at is null) or status = 'expired')
);
create index approvals_pending_idx on public.approvals (user_id, created_at desc) where status = 'pending';
create index approvals_user_idx on public.approvals (user_id, created_at desc);

alter table public.webauthn_challenges
  add constraint webauthn_challenges_approval_fk foreign key (approval_id) references public.approvals (id) on delete cascade;

-- ─────────────────────────────────────────────────────────────────────────────
-- Payment requests (Solana Pay style) and bookings
-- ─────────────────────────────────────────────────────────────────────────────

-- Generic "please pay X to Y" — merchant checkouts now, user invoices later.
create table public.payment_requests (
  id                     uuid primary key default gen_random_uuid(),
  network                public.network not null,
  reference              public.solana_address not null unique,   -- Solana Pay reference key, locates the paying tx
  recipient_address      public.solana_address not null,
  token_id               uuid not null references public.tokens (id),
  amount                 public.token_amount not null check (amount > 0),
  label                  text not null,
  message                text,
  memo                   text,
  requester_merchant_id  uuid references public.merchants (id) on delete cascade,
  requester_user_id      uuid references public.users (id) on delete cascade,
  payer_user_id          uuid references public.users (id) on delete set null,
  status                 public.payment_request_status not null default 'open',
  expires_at             timestamptz,
  paid_tx_sig            public.solana_signature,
  paid_at                timestamptz,
  created_at             timestamptz not null default now(),
  updated_at             timestamptz not null default now(),
  check (num_nonnulls(requester_merchant_id, requester_user_id) = 1),
  check ((status = 'paid') = (paid_tx_sig is not null))
);
create index payment_requests_open_idx on public.payment_requests (created_at desc) where status = 'open';

create table public.bookings (
  id                  uuid primary key default gen_random_uuid(),
  merchant_id         uuid not null references public.merchants (id) on delete cascade,
  slot_id             uuid not null,
  user_id             uuid references public.users (id) on delete set null,
  guest_name          text not null,
  party_size          smallint not null check (party_size > 0),
  status              public.booking_status not null default 'pending_payment',
  payment_request_id  uuid unique references public.payment_requests (id) on delete set null,
  agent_run_id        uuid references public.agent_runs (id) on delete set null,
  created_at          timestamptz not null default now(),
  updated_at          timestamptz not null default now(),
  foreign key (slot_id, merchant_id) references public.merchant_slots (id, merchant_id) on delete cascade
);
create unique index bookings_one_live_per_slot on public.bookings (slot_id) where status in ('pending_payment', 'confirmed');
create index bookings_user_idx on public.bookings (user_id);

-- ─────────────────────────────────────────────────────────────────────────────
-- Transactions (our ledger of everything on-chain that touches a user wallet)
-- ─────────────────────────────────────────────────────────────────────────────

create table public.transactions (
  id                    uuid primary key default gen_random_uuid(),
  user_id               uuid not null references public.users (id) on delete cascade,
  wallet_id             uuid not null,
  kind                  public.tx_kind not null,
  direction             public.tx_direction not null,
  status                public.tx_status not null default 'building',
  signer                public.tx_signer not null,
  signature             public.solana_signature,           -- known once signed (before send). Unique per wallet: a
                                                            -- Lune→Lune payment is one outgoing + one incoming row
  idempotency_key       text,                               -- "<agent_run_id>:<tool_call_id>" — stops the server repeating a
                                                            -- tool call. Client retries: agent_runs.client_request_id;
                                                            -- Siri: app guard (same counterparty+amount within ~2 min → confirm)
  token_id              uuid references public.tokens (id),
  amount                public.token_amount,
  counterparty_address  public.solana_address,
  contact_id            uuid,
  memo                  text,
  approval_id           uuid references public.approvals (id) on delete set null,
  agent_run_id          uuid references public.agent_runs (id) on delete set null,
  payment_request_id    uuid references public.payment_requests (id) on delete set null,
  fee_lamports          bigint,
  slot                  bigint,
  block_time            timestamptz,
  error_code            text,                               -- program error, e.g. limit exceeded / destination not allowed
  error_message         text,
  submitted_at          timestamptz,
  confirmed_at          timestamptz,
  created_at            timestamptz not null default now(),
  updated_at            timestamptz not null default now(),
  unique (user_id, idempotency_key),
  unique (wallet_id, signature),
  foreign key (wallet_id, user_id) references public.wallets (id, user_id) on delete cascade,
  foreign key (contact_id, user_id) references public.contacts (id, user_id) on delete set null (contact_id),
  check ((token_id is null) = (amount is null)),
  check (status in ('building', 'failed', 'dropped') or signature is not null),   -- failed w/o sig = failed before landing
  check (kind not in ('transfer', 'merchant_payment', 'faucet_grant') or (amount is not null and counterparty_address is not null))
);
create index transactions_user_idx on public.transactions (user_id, created_at desc);
create index transactions_wallet_idx on public.transactions (wallet_id, created_at desc);
create index transactions_signature_idx on public.transactions (signature);
create index transactions_counterparty_idx on public.transactions (user_id, counterparty_address);
create index transactions_pending_idx on public.transactions (status) where status in ('building', 'submitted');

-- ─────────────────────────────────────────────────────────────────────────────
-- Events (analytics + security log: lookalike warnings, blocked attacks, faucet, onboarding funnel)
-- ─────────────────────────────────────────────────────────────────────────────

create table public.events (
  id          bigint generated always as identity primary key,
  user_id     uuid references public.users (id) on delete set null,
  type        text not null check (type ~ '^[a-z_]+(\.[a-z_]+)+$'),   -- e.g. 'security.lookalike_warning'
  payload     jsonb not null default '{}',
  created_at  timestamptz not null default now()
);
create index events_type_idx on public.events (type, created_at desc);
create index events_user_idx on public.events (user_id, created_at desc);

-- ─────────────────────────────────────────────────────────────────────────────
-- updated_at triggers
-- ─────────────────────────────────────────────────────────────────────────────

do $$
declare t text;
begin
  foreach t in array array[
    'users', 'wallets', 'wallet_signers', 'allowances', 'allowance_destinations', 'merchant_slots', 'contacts', 'contact_addresses',
    'approvals', 'payment_requests', 'bookings', 'transactions'
  ] loop
    execute format('create trigger %I_set_updated_at before update on public.%I for each row execute function public.set_updated_at()', t, t);
  end loop;
end $$;

-- ─────────────────────────────────────────────────────────────────────────────
-- Lock down: RLS on everything, no policies → only the service role (server) can touch data.
-- ─────────────────────────────────────────────────────────────────────────────

alter default privileges for role postgres in schema public revoke all on tables from anon, authenticated;
alter default privileges for role postgres in schema public revoke all on sequences from anon, authenticated;
alter default privileges for role postgres in schema public revoke all on functions from anon, authenticated;
-- Postgres grants EXECUTE on new functions to PUBLIC by default — close that so future RPCs aren't anon-callable.
alter default privileges for role postgres in schema public revoke execute on functions from public;
revoke execute on function public.set_updated_at() from public;

do $$
declare t record;
begin
  for t in select tablename from pg_tables where schemaname = 'public' loop
    execute format('alter table public.%I enable row level security', t.tablename);
    execute format('revoke all on public.%I from anon, authenticated', t.tablename);
  end loop;
end $$;
