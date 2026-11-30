-- Silver Vert schema. PHI/PII columns are tagged with COMMENT.
-- Everything lives in its own 'silver' schema so it can share a Supabase project safely.
create schema if not exists silver;
set search_path = silver, public, extensions;

create type role as enum ('owner','admin','office','rn','contractor');

-- identity ------------------------------------------------------------------
create table staff (
  id uuid primary key references auth.users on delete cascade,
  full_name text not null,
  email text not null unique,
  role role not null default 'contractor',
  phone text,
  hire_date date,
  active boolean not null default true,
  created_at timestamptz not null default now()
);
comment on column staff.phone is 'PII: phone';

create table invites (
  email text primary key,
  full_name text not null,
  role role not null default 'contractor'
);

create function handle_new_user() returns trigger language plpgsql security definer set search_path = silver, public as $$
declare i invites;
begin
  select * into i from invites where lower(email) = lower(new.email);
  if found then
    insert into staff (id, full_name, email, role) values (new.id, i.full_name, new.email, i.role);
  end if;
  return new;
end $$;
create trigger silver_on_auth_user_created after insert on auth.users for each row execute function handle_new_user();

-- For people invited after their first sign-in.
create function claim_invite() returns void language sql security definer set search_path = silver, public as $$
  insert into staff (id, full_name, email, role)
  select u.id, i.full_name, u.email, i.role from auth.users u join invites i on lower(i.email) = lower(u.email)
  where u.id = auth.uid() on conflict (id) do nothing
$$;

create function my_role() returns role language sql stable security definer set search_path = silver, public as $$
  select role from staff where id = auth.uid() and active
$$;
create function is_manager() returns boolean language sql stable as $$
  select coalesce(my_role() in ('owner','admin','office','rn'), false)
$$;

-- people --------------------------------------------------------------------
create table clients (
  id uuid primary key default gen_random_uuid(),
  full_name text not null,
  dob date,
  address text,
  phone text,
  ma_id text,
  service_type text,           -- e.g. PCA, CFSS, skilled nursing
  care_plan text,
  start_date date,
  next_review_on date,         -- service plan review due
  active boolean not null default true,
  created_at timestamptz not null default now()
);
comment on column clients.full_name is 'PHI: name';
comment on column clients.dob is 'PHI: date_of_birth';
comment on column clients.address is 'PHI: address';
comment on column clients.phone is 'PHI: phone';
comment on column clients.ma_id is 'PHI: medicaid_id';
comment on column clients.care_plan is 'PHI: care_plan';

-- operations ----------------------------------------------------------------
create table shifts (
  id uuid primary key default gen_random_uuid(),
  client_id uuid not null references clients,
  staff_id uuid not null references staff,
  starts_at timestamptz not null,
  ends_at timestamptz not null check (ends_at > starts_at),
  created_at timestamptz not null default now()
);
create index on shifts (staff_id, starts_at);

create table time_entries (
  id uuid primary key default gen_random_uuid(),
  shift_id uuid references shifts,
  staff_id uuid not null references staff default auth.uid(),
  client_id uuid not null references clients,
  clock_in timestamptz not null default now(),
  clock_out timestamptz,
  in_lat double precision, in_lng double precision,
  out_lat double precision, out_lng double precision
);
comment on column time_entries.in_lat is 'PHI: client_location';
create unique index one_open_entry on time_entries (staff_id) where clock_out is null;

create table service_notes (
  id uuid primary key default gen_random_uuid(),
  time_entry_id uuid not null unique references time_entries,
  staff_id uuid not null references staff default auth.uid(),
  tasks_done text not null,          -- T-Log: tasks performed
  note text not null,
  client_declined text,
  signed_at timestamptz not null default now(),
  rn_reviewed_by uuid references staff,
  rn_reviewed_at timestamptz,
  rn_comment text
);
comment on column service_notes.note is 'PHI: visit_note';

-- compliance ----------------------------------------------------------------
create table binders (
  id serial primary key,
  number int not null unique,
  title text not null,
  description text
);

create type req_kind as enum ('policy','signature','training','document','review');

create table requirements (
  id uuid primary key default gen_random_uuid(),
  binder_id int not null references binders,
  title text not null,
  kind req_kind not null default 'document',
  assignee_id uuid references staff,      -- training/signature for a person
  frequency_months int,                   -- null = one-time
  completed_on date,
  due_on date,
  evidence_path text,                     -- storage object in 'evidence' bucket
  completed_by uuid references staff
);
create index on requirements (binder_id);

create table app_links (
  id serial primary key,
  name text not null,
  url text not null,
  icon text not null default '🔗',
  sort int not null default 0
);

create table briefings (
  id uuid primary key default gen_random_uuid(),
  created_at timestamptz not null default now(),
  body text not null
);

-- audit ---------------------------------------------------------------------
create table audit_log (
  id bigserial primary key,
  at timestamptz not null default now(),
  actor uuid default auth.uid(),
  action text not null,          -- insert/update/delete/read
  table_name text not null,
  row_id text,
  before jsonb,
  after jsonb
);

create function audit() returns trigger language plpgsql security definer set search_path = silver, public as $$
begin
  insert into audit_log (action, table_name, row_id, before, after)
  values (lower(tg_op), tg_table_name,
          coalesce((to_jsonb(new)->>'id'), (to_jsonb(old)->>'id')),
          case when tg_op <> 'INSERT' then to_jsonb(old) end,
          case when tg_op <> 'DELETE' then to_jsonb(new) end);
  return coalesce(new, old);
end $$;

do $$ declare t text; begin
  foreach t in array array['staff','invites','clients','shifts','time_entries','service_notes','binders','requirements','app_links'] loop
    execute format('create trigger audit_%1$s after insert or update or delete on silver.%1$s for each row execute function silver.audit()', t);
  end loop;
end $$;

-- PHI read logging, called by the app when a client record is opened.
create function log_read(t text, rid text) returns void language sql security definer set search_path = silver, public as $$
  insert into audit_log (action, table_name, row_id) values ('read', t, rid)
$$;

-- Clock-out always uses server time; contractors cannot edit entries otherwise.
create function clock_out(eid uuid, lat double precision, lng double precision) returns void language sql security definer set search_path = silver, public as $$
  update time_entries set clock_out = now(), out_lat = lat, out_lng = lng where id = eid and staff_id = auth.uid() and clock_out is null
$$;

-- A contractor acknowledges a policy/signature item assigned to them; nothing else.
create function sign_requirement(rid uuid) returns void language sql security definer set search_path = silver, public as $$
  update requirements set completed_on = current_date, completed_by = auth.uid(),
    due_on = case when frequency_months is not null then (current_date + make_interval(months => frequency_months))::date end
  where id = rid and assignee_id = auth.uid() and kind in ('signature','policy')
$$;

-- row level security --------------------------------------------------------
alter table staff enable row level security;
alter table invites enable row level security;
alter table clients enable row level security;
alter table shifts enable row level security;
alter table time_entries enable row level security;
alter table service_notes enable row level security;
alter table binders enable row level security;
alter table requirements enable row level security;
alter table app_links enable row level security;
alter table briefings enable row level security;
alter table audit_log enable row level security;

create policy staff_read on staff for select using (id = auth.uid() or is_manager());
create policy staff_admin on staff for update using (my_role() in ('owner','admin'));
create policy invites_admin on invites for all using (my_role() in ('owner','admin'));

create policy clients_mgr on clients for all using (is_manager());
create policy clients_assigned on clients for select using (
  exists (select 1 from shifts s where s.client_id = clients.id and s.staff_id = auth.uid()));

create policy shifts_mgr on shifts for all using (is_manager());
create policy shifts_own on shifts for select using (staff_id = auth.uid());

create policy te_mgr on time_entries for all using (is_manager());
create policy te_own_read on time_entries for select using (staff_id = auth.uid());
create policy te_own_in on time_entries for insert with check (
  staff_id = auth.uid() and exists (select 1 from shifts s where s.client_id = time_entries.client_id and s.staff_id = auth.uid()));

create policy notes_mgr on service_notes for all using (is_manager());
create policy notes_own_read on service_notes for select using (staff_id = auth.uid());
create policy notes_own_in on service_notes for insert with check (
  staff_id = auth.uid() and exists (select 1 from time_entries t where t.id = time_entry_id and t.staff_id = auth.uid()));

create policy binders_read on binders for select using (my_role() is not null);
create policy binders_admin on binders for all using (my_role() in ('owner','admin'));
create policy req_mgr on requirements for all using (is_manager());
create policy req_own on requirements for select using (assignee_id = auth.uid());

create policy apps_read on app_links for select using (my_role() is not null);
create policy apps_admin on app_links for all using (my_role() in ('owner','admin'));

create policy briefings_owner on briefings for select using (my_role() in ('owner','admin'));

create policy audit_owner_read on audit_log for select using (my_role() = 'owner');
-- No insert/update/delete policies: only security-definer triggers/functions write; nobody edits.

-- files: private evidence bucket, managers only -----------------------------
insert into storage.buckets (id, name, public) values ('evidence','evidence', false);
create policy silver_evidence_mgr on storage.objects for all
  using (bucket_id = 'evidence' and silver.is_manager())
  with check (bucket_id = 'evidence' and silver.is_manager());

-- Signed notes are locked: only the RN review fields may change.
create function lock_signed_note() returns trigger language plpgsql set search_path = silver, public as $$
begin
  if (new.tasks_done, new.note, new.client_declined, new.signed_at, new.staff_id, new.time_entry_id)
     is distinct from (old.tasks_done, old.note, old.client_declined, old.signed_at, old.staff_id, old.time_entry_id) then
    raise exception 'Signed notes cannot be edited';
  end if;
  return new;
end $$;
create trigger lock_signed_note before update on service_notes for each row execute function lock_signed_note();
create policy notes_no_delete on service_notes as restrictive for delete using (false);

-- API access to the silver schema (RLS still decides which rows).
grant usage on schema silver to anon, authenticated, service_role;
grant all on all tables in schema silver to authenticated, service_role;
grant all on all sequences in schema silver to authenticated, service_role;
grant execute on all functions in schema silver to authenticated, service_role;
alter default privileges in schema silver grant all on tables to authenticated, service_role;
alter default privileges in schema silver grant all on sequences to authenticated, service_role;
alter default privileges in schema silver grant execute on functions to authenticated, service_role;
