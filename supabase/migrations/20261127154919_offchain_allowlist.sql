-- The recipient allowlist moves off-chain.
--
-- On-chain the AI key has one limit: its spending cap per period (allowances.period_limit). WHO it may pay —
-- "saved contacts only" (allowances.allowlist_only) — is enforced by the server from contact_addresses.
-- A saved address counts once an owner device has confirmed it with a signature (no transaction):
--   pending_add → active → pending_remove → removed
-- The AI may pay an address only while it is 'active'. Nothing the agent can call writes to these tables.

alter table public.contact_addresses
  add column state public.onchain_state not null default 'pending_add',
  add column confirmed_by_signer_id uuid references public.wallet_signers (id) on delete set null;  -- the owner device that confirmed it

-- Was: the per-allowance copy of the on-chain destination list.
drop table public.allowance_destinations;
