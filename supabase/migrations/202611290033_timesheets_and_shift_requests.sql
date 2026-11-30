-- Mirrors production 20261129063345 timesheets_and_shift_requests.
create table silver.timesheets (
  id uuid primary key default gen_random_uuid(),
  staff_id uuid not null references silver.staff(id),
  period_start date not null,
  status text not null default 'submitted' check (status in ('submitted','approved')),
  submitted_at timestamptz not null default now(),
  approved_by uuid references silver.staff(id),
  approved_at timestamptz,
  org_id uuid not null default silver.default_org() references silver.orgs(id),
  unique (staff_id, period_start)
);
create table silver.shift_requests (
  id uuid primary key default gen_random_uuid(),
  shift_id uuid not null references silver.shifts(id) on delete cascade,
  staff_id uuid not null references silver.staff(id),
  status text not null default 'pending' check (status in ('pending','approved','declined')),
  created_at timestamptz not null default now(),
  org_id uuid not null default silver.default_org() references silver.orgs(id),
  unique (shift_id, staff_id)
);
alter table silver.timesheets enable row level security;
alter table silver.shift_requests enable row level security;
create policy org_wall on silver.timesheets as restrictive for all using (org_id = silver.my_org()) with check (org_id = silver.my_org());
create policy org_wall on silver.shift_requests as restrictive for all using (org_id = silver.my_org()) with check (org_id = silver.my_org());
create policy ts_own_read on silver.timesheets for select using (silver.my_role() is not null and staff_id = (select auth.uid()));
create policy ts_own_submit on silver.timesheets for insert with check (silver.my_role() is not null and staff_id = (select auth.uid()) and status = 'submitted');
create policy ts_mgr on silver.timesheets for all using (silver.is_manager());
create policy sr_own_read on silver.shift_requests for select using (silver.my_role() is not null and staff_id = (select auth.uid()));
create policy sr_own_ask on silver.shift_requests for insert with check (silver.my_role() is not null and staff_id = (select auth.uid()) and status = 'pending' and exists (select 1 from silver.shifts s where s.id = shift_id and s.staff_id is null and s.starts_at > now()));
create policy sr_mgr on silver.shift_requests for all using (silver.is_manager());
-- staff can see open (unassigned) future shifts so they can ask for them
create policy shifts_open_read on silver.shifts for select using (silver.my_role() is not null and staff_id is null);
grant select, insert, update, delete on silver.timesheets, silver.shift_requests to authenticated;
grant all on silver.timesheets, silver.shift_requests to service_role;
create trigger fk_same_org before insert or update on silver.timesheets for each row execute function silver.fk_same_org();
create trigger fk_same_org before insert or update on silver.shift_requests for each row execute function silver.fk_same_org();
create trigger audit_timesheets after insert or delete or update on silver.timesheets for each row execute function silver.audit();
create trigger audit_shift_requests after insert or delete or update on silver.shift_requests for each row execute function silver.audit();
