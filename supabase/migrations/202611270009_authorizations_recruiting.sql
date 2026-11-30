-- Service authorizations (hours approved per client) and a small hiring pipeline. Managers read; writes go through server actions after a role check.
create table silver.authorizations (
  id uuid primary key default gen_random_uuid(),
  client_id uuid not null references silver.clients(id),
  auth_number text not null,
  starts_on date not null, ends_on date not null check (ends_on >= starts_on),
  hours_authorized numeric(7,2) not null check (hours_authorized >= 0),
  created_at timestamptz not null default now()
);
create table silver.candidates (
  id uuid primary key default gen_random_uuid(),
  full_name text not null check (length(full_name) <= 120),
  role_title text not null default 'Caregiver',
  stage smallint not null default 1 check (stage between 1 and 7),
  created_at timestamptz not null default now()
);
create table silver.candidate_items (
  id uuid primary key default gen_random_uuid(),
  candidate_id uuid not null references silver.candidates(id) on delete cascade,
  title text not null check (length(title) <= 120),
  status text not null default 'requested' check (status in ('requested','uploaded','verified')),
  due_on date,
  created_at timestamptz not null default now()
);
alter table silver.authorizations enable row level security;
alter table silver.candidates enable row level security;
alter table silver.candidate_items enable row level security;
revoke all on silver.authorizations, silver.candidates, silver.candidate_items from public, anon, authenticated;
grant select on silver.authorizations, silver.candidates, silver.candidate_items to authenticated;
grant all on silver.authorizations, silver.candidates, silver.candidate_items to service_role;
create policy auth_mgr on silver.authorizations for select using (silver.is_manager());
create policy cand_mgr on silver.candidates for select using (silver.is_manager());
create policy cand_items_mgr on silver.candidate_items for select using (silver.is_manager());
create trigger audit_authorizations after insert or update or delete on silver.authorizations for each row execute function silver.audit();
create trigger audit_candidates after insert or update or delete on silver.candidates for each row execute function silver.audit();
create trigger audit_candidate_items after insert or update or delete on silver.candidate_items for each row execute function silver.audit();

-- Fictional demo rows.
do $$
declare c uuid[]; k uuid; begin
  select array_agg(id order by full_name) into c from silver.clients where active;
  if array_length(c,1) >= 6 then
    insert into silver.authorizations (client_id, auth_number, starts_on, ends_on, hours_authorized) values
      (c[1], 'PA-42001', date '2026-08-01', date '2027-01-31', 140),
      (c[2], 'PA-42003', date '2026-08-01', date '2027-01-31', 90),
      (c[3], 'PA-42005', date '2026-08-01', date '2027-01-31', 160),
      (c[4], 'PA-42007', date '2026-08-01', date '2026-12-04', 120),
      (c[5], 'PA-42010', date '2026-08-01', date '2027-01-31', 6),
      (c[6], 'PA-42013', date '2026-05-01', date '2026-10-31', 100);
  end if;
  insert into silver.candidates (full_name, role_title, stage) values ('Tess Moreau','Caregiver (PCA)',3), ('Victor Nakamura','Caregiver (PCA)',2) ;
  insert into silver.candidates (full_name, role_title, stage) values ('Sam Rivera','Caregiver (PCA)',5) returning id into k;
  insert into silver.candidate_items (candidate_id, title, status, due_on) values
    (k,'CPR / First Aid certification','uploaded', current_date + 5),
    (k,'Background study (external)','requested', current_date + 10),
    (k,'Caregiver handbook acknowledgment','requested', current_date + 3);
end $$;
