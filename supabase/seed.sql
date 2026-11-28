-- Local/dev seed. Runs on `bun run db:reset`.

-- The test dollar is priced as mainnet USDC (price_mint). The other test tokens come with the real_swaps migration.
insert into public.tokens (network, mint, symbol, name, decimals, is_default, price_mint, icon_url) values
  ('devnet', '2VCr972NnAEqVufkwgsN2vRun5pQSLyzAbuh8y7nt8qo', 'tUSD', 'Lune test dollar', 6, true, 'EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v',
   'https://static.datapi.jup.ag/token-icons/6c4e5669d2a438653105399865445682e4a6cb51e19e1e61dc97578cd27bb9b2.webp'),
  ('devnet', '4zMMC9srt5Ri5X14GAgXhaHii3GnPAEERYPJgZJDncDU', 'USDC', 'USD Coin (devnet)', 6, false, null, null);

-- Demo merchant (clearly labeled demo). Wallet key: .keys/merchant.json
insert into public.merchants (slug, name, category, description, address_line, network, wallet_address, is_demo) values
  ('supra-house', 'Supra House (demo)', 'restaurant',
   'Georgian supper club — demo merchant for Lune agent bookings.', 'Kostava St, Tbilisi', 'devnet',
   '4AMmDaFQ1gmChuPuy1SjuSuBs3TWL7rcHaHW4yHJMf9Z', true);

-- Tables every 30 min, 18:00–22:00 Tbilisi time, for the next 7 days. 10 tUSD deposit.
insert into public.merchant_slots (merchant_id, starts_at, table_label, max_party, token_id, deposit_amount)
select m.id,
       (d::date + time '18:00' + n * interval '30 minutes') at time zone 'Asia/Tbilisi',
       tbl.label,
       tbl.max_party,
       tk.id,
       10000000
from public.merchants m
cross join public.tokens tk
cross join generate_series((now() at time zone 'Asia/Tbilisi')::date, (now() at time zone 'Asia/Tbilisi')::date + 6, interval '1 day') d
cross join generate_series(0, 8) n   -- 18:00, 18:30, … 22:00
cross join (values ('T1', 2), ('T2', 4), ('T3', 6)) as tbl(label, max_party)
where m.slug = 'supra-house' and tk.symbol = 'tUSD' and tk.network = 'devnet';
