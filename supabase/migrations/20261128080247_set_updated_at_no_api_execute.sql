-- Hosted Supabase grants `anon` and `authenticated` EXECUTE on every function `postgres` creates in `public`, and
-- `set_updated_at()` was created before the init migration turned that default off. It is a trigger function and
-- PostgREST does not expose it, but nothing reachable from the browser should hold a privilege on it.
revoke execute on function public.set_updated_at() from anon, authenticated;
