-- Sign-in limiter hardening (auth audit #11).
-- 1. One caller at a time per key: a transaction-scoped advisory lock, so simultaneous requests cannot all count
--    "under the limit" and slip through together.
-- 2. The sweep of day-old rows uses an index on time, and runs on about 1 call in 100 instead of every call.
-- Undo: re-run the function body from 202611290035_rate_limit.sql; drop index silver.rate_hits_at;
create index if not exists rate_hits_at on silver.rate_hits (at);

create or replace function silver.rate_hit(k text, lim int, win interval) returns boolean
language plpgsql security definer set search_path to 'silver', 'public' as $$
declare n int;
begin
  perform pg_advisory_xact_lock(hashtext('silver.rate_hit:' || k));
  if random() < 0.01 then delete from silver.rate_hits where at < now() - interval '1 day'; end if;
  select count(*) into n from silver.rate_hits where key = k and at > now() - win;
  if n >= lim then return false; end if;
  insert into silver.rate_hits (key) values (k);
  return true;
end $$;
revoke all on function silver.rate_hit(text, int, interval) from public, anon, authenticated;
grant execute on function silver.rate_hit(text, int, interval) to service_role;
