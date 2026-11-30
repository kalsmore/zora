-- Sign-in / sign-up throttle. Closed table (no org_id, no policies): only the service role calls rate_hit().
create table silver.rate_hits (
  key text not null,
  at timestamptz not null default now()
);
create index rate_hits_key_at on silver.rate_hits (key, at);
alter table silver.rate_hits enable row level security;
revoke all on silver.rate_hits from public, anon, authenticated;
grant all on silver.rate_hits to service_role;

-- true = allowed (and counted), false = over the limit. Also sweeps rows older than a day.
create function silver.rate_hit(k text, lim int, win interval) returns boolean
language plpgsql security definer set search_path to 'silver', 'public' as $$
declare n int;
begin
  delete from silver.rate_hits where at < now() - interval '1 day';
  select count(*) into n from silver.rate_hits where key = k and at > now() - win;
  if n >= lim then return false; end if;
  insert into silver.rate_hits (key) values (k);
  return true;
end $$;
revoke all on function silver.rate_hit(text, int, interval) from public, anon, authenticated;
grant execute on function silver.rate_hit(text, int, interval) to service_role;
