-- Self-serve agencies (tenants). Isolated from ICC's staff-based data: tenants live only in these tables.
create table silver.orgs (
  id uuid primary key default gen_random_uuid(),
  name text not null check (length(name) between 2 and 120),
  owner_id uuid not null,
  status text not null default 'unpaid' check (status in ('unpaid','active','past_due','canceled')),
  stripe_customer text, stripe_sub text,
  created_at timestamptz not null default now()
);
create table silver.org_members (
  org_id uuid not null references silver.orgs on delete cascade,
  user_id uuid not null,
  role text not null default 'member' check (role in ('owner','admin','member')),
  primary key (org_id, user_id)
);
create table silver.org_folders (
  id uuid primary key default gen_random_uuid(),
  org_id uuid not null references silver.orgs on delete cascade,
  name text not null check (length(name) between 1 and 120),
  body text not null default '' check (length(body) <= 20000),
  status text not null default 'draft' check (status in ('draft','ready')),
  last_reviewed_at timestamptz,
  created_at timestamptz not null default now()
);
create table silver.ai_proposals (
  id uuid primary key default gen_random_uuid(),
  org_id uuid not null references silver.orgs on delete cascade,
  folder_id uuid references silver.org_folders on delete cascade,
  kind text not null, title text not null, detail text not null default '',
  status text not null default 'pending' check (status in ('pending','approved','rejected')),
  decided_by uuid, decided_at timestamptz,
  created_at timestamptz not null default now()
);
create function silver.in_org(o uuid) returns boolean language sql stable security definer set search_path = silver, public as
  $$ select exists (select 1 from silver.org_members where org_id = o and user_id = auth.uid()) $$;
revoke execute on function silver.in_org(uuid) from public, anon;
grant execute on function silver.in_org(uuid) to authenticated;
alter table silver.orgs enable row level security;
alter table silver.org_members enable row level security;
alter table silver.org_folders enable row level security;
alter table silver.ai_proposals enable row level security;
create policy orgs_read on silver.orgs for select using (silver.in_org(id));
create policy members_read on silver.org_members for select using (user_id = auth.uid() or silver.in_org(org_id));
create policy folders_read on silver.org_folders for select using (silver.in_org(org_id));
create policy proposals_read on silver.ai_proposals for select using (silver.in_org(org_id));
revoke all on silver.orgs, silver.org_members, silver.org_folders, silver.ai_proposals from public, anon, authenticated;
grant select on silver.orgs, silver.org_members, silver.org_folders, silver.ai_proposals to authenticated;
grant all on silver.orgs, silver.org_members, silver.org_folders, silver.ai_proposals to service_role;
create trigger audit_orgs after insert or update or delete on silver.orgs for each row execute function silver.audit();
create trigger audit_org_folders after insert or update or delete on silver.org_folders for each row execute function silver.audit();
create trigger audit_ai_proposals after insert or update or delete on silver.ai_proposals for each row execute function silver.audit();
