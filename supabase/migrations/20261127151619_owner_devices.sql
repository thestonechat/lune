-- Owner devices and client-side signing.
--
-- The extension is a wallet (ed25519 device key); the phone joins it by QR with a passkey. Owner keys never reach
-- the server, so every owner action is build → client signs → submit:
--   * approvals keep the challenge between the two calls and record which signer decided.
--   * pairing_codes becomes "add to phone": created by the unlocked extension, claimed on the phone with a new
--     passkey, completed by an owner-signed add_signer approval. The phone then gets a web session.
-- Swaps and automation rules go through approvals as well.

alter type public.approval_kind add value if not exists 'swap';
alter type public.approval_kind add value if not exists 'create_rule';
alter type public.tx_kind add value if not exists 'swap';

-- "Arc extension", "iPhone". Null for the AI key.
alter table public.wallet_signers add column label text;

-- owner_challenge: { signerId, challenge } — the OwnerChallenge (@lune/core/solana) built by "prepare" and the
-- wallet_signers row it was built for. Replaces tx_message, which could only hold a device-key message.
alter table public.approvals
  drop column tx_message,
  drop column decided_by_passkey_id,
  add column owner_challenge jsonb,
  add column decided_by_signer_id uuid references public.wallet_signers (id) on delete set null;

-- pending: claimed_at is null · claimed: claimed_at set, consumed_at null · completed: consumed_at set.
alter table public.pairing_codes
  drop constraint pairing_codes_kind_check,                                    -- the phone's session is 'web'
  add column claimed_at timestamptz,
  add column claim_token_hash bytea unique check (length(claim_token_hash) = 32),  -- the phone polls with this token
  add column signer_id uuid references public.wallet_signers (id) on delete set null,  -- pending passkey signer created by the claim
  add column approval_id uuid references public.approvals (id) on delete set null,     -- the add_signer approval the extension signs
  add constraint pairing_codes_claim_check check ((claimed_at is null) = (claim_token_hash is null));
