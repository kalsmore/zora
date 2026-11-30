-- ZovaVera-wide switches (first one: ai_kill). Closed like platform_admins: only the server, never a signed-in user.
-- Undo: drop table silver.platform_flags;
create table silver.platform_flags (
  key text primary key check (key in ('ai_kill')),
  value text not null,
  updated_at timestamptz not null default now(),
  updated_by uuid
);
alter table silver.platform_flags enable row level security;
revoke all on silver.platform_flags from public, anon, authenticated;
grant all on silver.platform_flags to service_role;
