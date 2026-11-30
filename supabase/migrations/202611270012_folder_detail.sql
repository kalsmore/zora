-- Mirrors production 20261127191631 folder_detail (the file used to hold only a comment): org_items/org_docs/org_events, folder approval columns, org-docs bucket, binders.approved_at.
alter table silver.org_folders add column approved_at timestamptz, add column approved_by uuid, add column responsible text, add column review_due date;
alter table silver.binders add column approved_at timestamptz, add column approved_by uuid;
create table silver.org_items (
  id uuid primary key default gen_random_uuid(),
  org_id uuid not null references silver.orgs on delete cascade,
  folder_id uuid not null references silver.org_folders on delete cascade,
  title text not null check (length(title) between 1 and 200),
  status text not null default 'pending' check (status in ('verified','pending','missing','expired','not_assessed','na')),
  responsible text, corrective_action text,
  created_at timestamptz not null default now()
);
create table silver.org_docs (
  id uuid primary key default gen_random_uuid(),
  org_id uuid not null references silver.orgs on delete cascade,
  folder_id uuid not null references silver.org_folders on delete cascade,
  name text not null, path text not null, size_bytes integer,
  uploaded_by uuid, created_at timestamptz not null default now()
);
create table silver.org_events (
  id bigint generated always as identity primary key,
  org_id uuid not null references silver.orgs on delete cascade,
  folder_id uuid not null references silver.org_folders on delete cascade,
  at timestamptz not null default now(), who uuid, what text not null
);
alter table silver.org_items enable row level security;
alter table silver.org_docs enable row level security;
alter table silver.org_events enable row level security;
create policy items_read on silver.org_items for select using (silver.in_org(org_id));
create policy docs_read on silver.org_docs for select using (silver.in_org(org_id));
create policy events_read on silver.org_events for select using (silver.in_org(org_id));
revoke all on silver.org_items, silver.org_docs, silver.org_events from public, anon, authenticated;
grant select on silver.org_items, silver.org_docs, silver.org_events to authenticated;
grant all on silver.org_items, silver.org_docs, silver.org_events to service_role;
create trigger audit_org_items after insert or update or delete on silver.org_items for each row execute function silver.audit();
create trigger audit_org_docs after insert or update or delete on silver.org_docs for each row execute function silver.audit();
insert into storage.buckets (id, name, public, file_size_limit) values ('org-docs', 'org-docs', false, 10485760) on conflict (id) do nothing;
