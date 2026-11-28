-- "I already have Lune": a new device asks to join a wallet, and a device that owns the wallet lets it in.
--
-- pairing_codes now holds both ways of adding an owner device:
--   started by an owner — user_id set from the start; the new phone claims the code with a new passkey (as before).
--   started by the new device — `device` holds its key and claim_token_hash its poll token from the start; user_id
--     stays null until an owner accepts the code on a device that has the wallet.
-- From "claimed" on (claimed_at set: wallet and key both known, add_signer approval open) the two are the same row.

alter table public.pairing_codes
  alter column user_id drop not null,
  add column device jsonb,                 -- join request: { kind, publicKey, label, passkey } — the key waiting for an owner
  add column rejected_at timestamptz,      -- an owner declined the join request before accepting it
  drop constraint pairing_codes_claim_check,
  add constraint pairing_codes_origin_check check (user_id is not null or (device is not null and claim_token_hash is not null)),
  add constraint pairing_codes_claimed_check check (claimed_at is null or (user_id is not null and claim_token_hash is not null)),
  add constraint pairing_codes_rejected_check check (rejected_at is null or claimed_at is null);

-- Request counters for endpoints that anyone can call or that take a guessable code. Fixed windows, kept in the
-- database because the API runs serverless (no shared memory). key = what is limited, e.g. 'join:create:<client>'.
create table public.rate_limits (
  key           text not null,
  window_start  timestamptz not null,
  count         integer not null default 1 check (count > 0),
  primary key (key, window_start)
);

alter table public.rate_limits enable row level security;
revoke all on public.rate_limits from anon, authenticated;
