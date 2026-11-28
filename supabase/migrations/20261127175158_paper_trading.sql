-- Paper trading (PLAN §6b, option A) and stored approval previews.
--
-- A swap has one real leg and one paper leg. The real leg is a transfer of the wallet's dollar token between the
-- vault and the bank, signed like any payment (so the AI's on-chain allowance caps it). The paper leg is the token
-- bought or sold at Jupiter's mainnet quote: it exists only as these two columns. A wallet's paper position in a
-- token = what its confirmed swaps bought (direction 'outgoing') minus what they sold (direction 'incoming').

alter table public.transactions
  add column paper_token_id uuid references public.tokens (id),
  add column paper_amount   public.token_amount check (paper_amount > 0),
  add check ((paper_token_id is null) = (paper_amount is null)),
  add check (paper_token_id is null or kind = 'swap');

-- Mainnet tokens a devnet wallet can hold on paper. Prices come from Jupiter by mint.
insert into public.tokens (network, mint, symbol, name, decimals) values
  ('mainnet', 'So11111111111111111111111111111111111111112', 'SOL', 'Solana', 9),
  ('mainnet', '3NZ9JMVBmGAqocybic2c7LQCJScmgsAZ6vQqTDzcqmJh', 'BTC', 'Bitcoin (wrapped)', 8),
  ('mainnet', '7vfCXTUXx5WJV5JADk17DUJ4ksgau7utNKj4b963voxs', 'ETH', 'Ether (wrapped)', 8),
  ('mainnet', 'JUPyiwrYJFskUPiHa7hkeR8VUtAeFoSYbKedZNsDvCN', 'JUP', 'Jupiter', 6),
  ('mainnet', 'DezXAZ8z7PnrnRJjz3wXBoRgixCa6xjnB7YaB1pPB263', 'BONK', 'Bonk', 5)
on conflict (network, mint) do nothing;

-- What the owner is shown before signing: the outcome simulated when the approval was created, with its warnings
-- (zod: simulationSchema). Stored so that polling an approval costs no RPC calls.
alter table public.approvals add column simulation jsonb;
