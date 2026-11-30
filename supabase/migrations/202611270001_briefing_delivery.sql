create table silver.briefing_delivery (
  briefing_day date not null,
  channel text not null check (channel in ('voice','sms','email')),
  status text not null check (status in ('requesting','requested','failed','unknown')),
  provider_id text,
  primary key (briefing_day, channel)
);
alter table silver.briefing_delivery enable row level security;
revoke all on silver.briefing_delivery from public, anon, authenticated;
grant select, insert, update on silver.briefing_delivery to service_role;
