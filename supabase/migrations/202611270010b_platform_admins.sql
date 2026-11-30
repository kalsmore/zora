-- Applied live with the tenants migration but never saved to the repo; restored here. ZovaVera's own staff: no policies, service role only.
create table silver.platform_admins (
  user_id uuid primary key,
  created_at timestamptz default now()
);
alter table silver.platform_admins enable row level security;
revoke all on silver.platform_admins from public, anon, authenticated;
grant all on silver.platform_admins to service_role;
