-- "I already have Lune": the new device can take its join request back (POST /api/join/cancel). The request then
-- reads "rejected", like one an owner turned down; this says that it was the device itself that closed it.
alter table public.pairing_codes
  add column cancelled_at timestamptz,
  add constraint pairing_codes_cancelled_check check (cancelled_at is null or device is not null);
