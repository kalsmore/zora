-- Backend audit B7. Server errors are a platform matter, not one agency's. Before this they were stored in
-- silver.app_errors under ICC's agency (default_org()) and emailed to ICC's owner, whatever agency hit them.
-- Closed like platform_flags / rate_hits: no agency column, RLS on, no policies, no grants to signed-in users or
-- visitors; only the server writes it and only platform admins (with MFA) see it on /platform. No audit trigger on
-- purpose: silver.audit() files rows under an agency, and this table belongs to none.
-- Undo: drop table silver.platform_errors;
create table silver.platform_errors (
  id bigserial primary key,
  at timestamptz not null default now(),
  path text not null check (length(path) <= 200),
  message text not null check (length(message) <= 400),  -- already redacted by lib/redact.ts
  digest text check (length(digest) <= 100),
  mailed boolean not null default false
);
create index platform_errors_at on silver.platform_errors (at desc);
alter table silver.platform_errors enable row level security;
revoke all on silver.platform_errors from public, anon, authenticated;
grant all on silver.platform_errors to service_role;
grant usage on sequence silver.platform_errors_id_seq to service_role;
