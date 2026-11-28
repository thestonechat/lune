-- Real swaps (PLAN §6b). Both sides of a swap now move on-chain, in one transaction with the bank: the wallet's
-- dollar token against devnet test tokens that stand for mainnet ones and are priced as them. Nothing is on paper.

-- 1. Tokens: which mainnet token a test token is priced as, and a picture.
alter table public.tokens
  add column price_mint public.solana_address,
  add column icon_url   text;

comment on column public.tokens.price_mint is
  'Mainnet mint whose market price this token follows (tSOL → SOL, the test dollar → USDC). A token with one can be swapped against the bank; it has the decimals of the token it stands for. Null = priced as itself.';

update public.tokens t
set icon_url = icon.url
from (values
  ('So11111111111111111111111111111111111111112', 'https://static.datapi.jup.ag/token-icons/79a96c7b893fd899512411dd07a8adf6f9e26dd135989f51d46ddb50f0b8bb6c.webp'),
  ('3NZ9JMVBmGAqocybic2c7LQCJScmgsAZ6vQqTDzcqmJh', 'https://static.datapi.jup.ag/token-icons/010fb6db6c343cd0f90214ab1770278012d0c58a091d1f64715343817dbfb27e.webp'),
  ('7vfCXTUXx5WJV5JADk17DUJ4ksgau7utNKj4b963voxs', 'https://static.datapi.jup.ag/token-icons/c575a248bb3d2411cfcf5483e768987eac04333b8ccf4ddf1ab11ca1970fa28b.webp'),
  ('JUPyiwrYJFskUPiHa7hkeR8VUtAeFoSYbKedZNsDvCN', 'https://static.datapi.jup.ag/token-icons/12254fdd34fa9a0ad62075bd3872df61e28584f9519fe00c744b71b514d4c3d7.webp'),
  ('DezXAZ8z7PnrnRJjz3wXBoRgixCa6xjnB7YaB1pPB263', 'https://static.datapi.jup.ag/token-icons/7461f749f396872bdba0559323970190e22056d87f08792ce597c00f3c23a6d0.webp')
) as icon (mint, url)
where t.network = 'mainnet' and t.mint = icon.mint;

-- The devnet stand-ins. Their mints are issued by the bank (packages/core/scripts/devnet-bank.ts), which also holds
-- the stock they are traded from.
insert into public.tokens (network, mint, symbol, name, decimals, price_mint, icon_url)
select 'devnet', test.mint, test.symbol, test.name, real.decimals, real.mint, real.icon_url
from (values
  ('6wi88YTvnmDLZCg9xdk5DSsrPKQ4cVPyG7mFxbizSNkZ', 'tSOL',  'Lune test SOL',     'So11111111111111111111111111111111111111112'),
  ('8vPqY1Ca64qPME1tUAnNoEh8UHhRDmeJCerfFkASguCy', 'tBTC',  'Lune test Bitcoin', '3NZ9JMVBmGAqocybic2c7LQCJScmgsAZ6vQqTDzcqmJh'),
  ('6ocPoB9kSxkrAGmnGKN1Qo9obSZgZUuNfzUE8zrECno4', 'tETH',  'Lune test Ether',   '7vfCXTUXx5WJV5JADk17DUJ4ksgau7utNKj4b963voxs'),
  ('GnHXhDcYeGAybR8eVJfDfdVyNR5G7FMG7Bfpsp8pPB9Y', 'tJUP',  'Lune test Jupiter', 'JUPyiwrYJFskUPiHa7hkeR8VUtAeFoSYbKedZNsDvCN'),
  ('EFCVCHw3BeDjfuXcd9zDj5MCkHNbUnnhZMBknzcjk9t5', 'tBONK', 'Lune test Bonk',    'DezXAZ8z7PnrnRJjz3wXBoRgixCa6xjnB7YaB1pPB263')
) as test (mint, symbol, name, price_mint)
join public.tokens real on real.network = 'mainnet' and real.mint = test.price_mint
on conflict (network, mint) do nothing;

-- The test dollar is priced as mainnet USDC. (A fresh database gets this from seed.sql, which creates the row.)
update public.tokens
set price_mint = 'EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v',
    icon_url   = 'https://static.datapi.jup.ag/token-icons/6c4e5669d2a438653105399865445682e4a6cb51e19e1e61dc97578cd27bb9b2.webp'
where network = 'devnet' and is_default;

-- 2. A swap on record: token_id / amount is what left the wallet (Lune's fee included), bought_* is what arrived,
--    fee_amount the part of `amount` that went to the treasury. Direction is 'outgoing'.
alter table public.transactions rename column paper_token_id to bought_token_id;
alter table public.transactions rename column paper_amount to bought_amount;
alter table public.transactions rename constraint transactions_paper_token_id_fkey to transactions_bought_token_id_fkey;
alter table public.transactions rename constraint transactions_paper_amount_check to transactions_bought_amount_check;
alter table public.transactions
  add column fee_amount public.token_amount check (fee_amount >= 0),
  add check (fee_amount is null or kind = 'swap');

-- 3. What was traded on paper so far. The records stay as history, rewritten to the new shape and to the test
--    tokens; the positions themselves were never on-chain and are not made up for (local test wallets only).
--    A paper sale was recorded the other way round: dollars in token_id, the token sold in the paper columns.
update public.transactions t
set token_id = test.id, amount = t.bought_amount, bought_token_id = t.token_id, bought_amount = t.amount, direction = 'outgoing'
from public.tokens real
join public.tokens test on test.network = 'devnet' and test.price_mint = real.mint
where t.kind = 'swap' and t.direction = 'incoming' and real.id = t.bought_token_id and real.network = 'mainnet';

update public.transactions t
set bought_token_id = test.id
from public.tokens real
join public.tokens test on test.network = 'devnet' and test.price_mint = real.mint
where t.kind = 'swap' and real.id = t.bought_token_id and real.network = 'mainnet';

-- Rules keep running: they now name the test token instead of the mainnet one.
update public.automation_rules r
set params = jsonb_set(
  r.params,
  array[named.field],
  jsonb_build_object('mint', test.mint, 'symbol', test.symbol, 'name', test.name, 'decimals', test.decimals, 'iconUrl', test.icon_url)
)
from (values ('dca', 'buy'), ('price_trigger', 'token')) as named (kind, field), public.tokens test
where r.params ->> 'kind' = named.kind
  and test.network = 'devnet'
  and test.price_mint = r.params -> named.field ->> 'mint';

-- Requests still waiting for a signature were made in paper terms and can no longer be carried out as written.
update public.approvals
set status = 'expired'
where status = 'pending'
  and (kind = 'swap' or (kind = 'create_rule' and payload -> 'params' ->> 'kind' <> 'recurring_pay'));
