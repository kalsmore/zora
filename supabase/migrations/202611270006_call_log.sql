-- One row per phone call we ask Retell to place, so a daily limit and a short cooldown can be enforced.
create table silver.call_log (
  id bigint generated always as identity primary key,
  at timestamptz not null default now(),
  kind text not null
);
create index on silver.call_log (at);
alter table silver.call_log enable row level security;
revoke all on silver.call_log from public, anon, authenticated;
grant select, insert on silver.call_log to service_role;
