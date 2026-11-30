-- Daily Operations: Therap-style T-Log, RN visits, care plan approval.
set search_path = silver, public, extensions;

-- T-Log ---------------------------------------------------------------------
create type tlog_level as enum ('Low','Medium','High');

create table tlogs (
  id uuid primary key default gen_random_uuid(),
  client_id uuid not null references clients,
  entered_by uuid not null references staff default auth.uid(),
  entered_at timestamptz not null default now(),
  types text[] not null check (cardinality(types) > 0 and types <@ array['Health','Notes','Follow-up','Behavior','Contacts','General']),
  level tlog_level not null default 'Low',
  summary text not null check (length(summary) between 1 and 250),
  description text check (length(description) <= 10000),
  reporter text,
  reported_on timestamptz,
  files text[] not null default '{}',     -- objects in the 'tlog' bucket
  reviewed_by uuid references staff,
  reviewed_at timestamptz,
  review_comment text
);
comment on column tlogs.summary is 'PHI: client_event';
comment on column tlogs.description is 'PHI: client_event';
create index on tlogs (client_id, entered_at desc);

create trigger audit_tlogs after insert or update or delete on tlogs for each row execute function audit();

create function lock_tlog() returns trigger language plpgsql set search_path = silver, public as $$
begin
  if (new.client_id, new.entered_by, new.entered_at, new.types, new.level, new.summary, new.description, new.reporter, new.reported_on, new.files)
     is distinct from (old.client_id, old.entered_by, old.entered_at, old.types, old.level, old.summary, old.description, old.reporter, old.reported_on, old.files) then
    raise exception 'Submitted T-Logs cannot be edited; add a new T-Log instead';
  end if;
  return new;
end $$;
create trigger lock_tlog before update on tlogs for each row execute function lock_tlog();

alter table tlogs enable row level security;
create policy tlogs_mgr_read on tlogs for select using (is_manager());
create policy tlogs_mgr_write on tlogs for insert with check (is_manager() and entered_by = auth.uid());
create policy tlogs_review on tlogs for update using (my_role() in ('rn','owner'));
create policy tlogs_own_read on tlogs for select using (entered_by = auth.uid());
create policy tlogs_own_in on tlogs for insert with check (
  entered_by = auth.uid() and exists (select 1 from shifts s where s.client_id = tlogs.client_id and s.staff_id = auth.uid()));

-- Attachments: each person uploads into their own folder; managers read all.
insert into storage.buckets (id, name, public) values ('tlog','tlog', false);
create policy silver_tlog_upload on storage.objects for insert
  with check (bucket_id = 'tlog' and silver.my_role() is not null and (storage.foldername(name))[1] = auth.uid()::text);
create policy silver_tlog_read on storage.objects for select
  using (bucket_id = 'tlog' and (silver.is_manager() or (storage.foldername(name))[1] = auth.uid()::text));

-- RN visits (assessments, supervision, reassessments) ------------------------
create table rn_visits (
  id uuid primary key default gen_random_uuid(),
  client_id uuid not null references clients,
  rn_id uuid not null references staff default auth.uid(),
  visit_on date not null,
  kind text not null check (kind in ('Initial assessment','Supervisory visit','Reassessment','Change in condition','Other')),
  supervised_staff_id uuid references staff,
  notes text,
  next_due_on date,
  created_at timestamptz not null default now()
);
comment on column rn_visits.notes is 'PHI: clinical_note';
create trigger audit_rn_visits after insert or update or delete on rn_visits for each row execute function audit();
alter table rn_visits enable row level security;
create policy rnv_read on rn_visits for select using (is_manager());
create policy rnv_write on rn_visits for all using (my_role() in ('rn','owner')) with check (my_role() in ('rn','owner'));

-- Care plan approval: any edit to the plan clears approval; only RN/owner approve.
alter table clients add column care_plan_approved_by uuid references staff, add column care_plan_approved_at timestamptz;

create function care_plan_approval() returns trigger language plpgsql set search_path = silver, public as $$
begin
  if new.care_plan is distinct from old.care_plan then
    new.care_plan_approved_by := null; new.care_plan_approved_at := null;
  elsif new.care_plan_approved_at is distinct from old.care_plan_approved_at and coalesce(my_role() not in ('rn','owner'), true) then
    raise exception 'Only an RN or the owner can approve a care plan';
  end if;
  return new;
end $$;
create trigger care_plan_approval before update on clients for each row execute function care_plan_approval();
