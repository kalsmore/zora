-- Run against a scratch DB after the migration + seed (see README). Fails loudly on any leak.
\set ON_ERROR_STOP 1
set search_path = silver, public;
grant usage on schema auth to authenticated;
insert into invites values ('a@icc.test','Amina A','contractor'),('b@icc.test','Bashir B','contractor'),('rn@icc.test','Rita RN','rn');
insert into auth.users values ('00000000-0000-0000-0000-00000000000a','a@icc.test'),('00000000-0000-0000-0000-00000000000b','b@icc.test'),
  ('00000000-0000-0000-0000-0000000000cc','rn@icc.test'),('00000000-0000-0000-0000-0000000000ff','stranger@gmail.com');
insert into clients (id, full_name) values ('11111111-0000-0000-0000-000000000001','Client X'),('11111111-0000-0000-0000-000000000002','Client Y');
insert into shifts (client_id, staff_id, starts_at, ends_at) values ('11111111-0000-0000-0000-000000000001','00000000-0000-0000-0000-00000000000a', now(), now() + interval '2 h');
insert into requirements (binder_id, title, kind, assignee_id, frequency_months) values (13,'Sign HIPAA policy','signature','00000000-0000-0000-0000-00000000000a',12);

do $$ begin assert (select count(*) from staff) = 3, 'invited users only'; end $$;

set role authenticated;
-- contractor B sees no clients and cannot clock in for X
set test.uid = '00000000-0000-0000-0000-00000000000b';
do $$ begin assert (select count(*) from clients) = 0, 'B must not see clients'; end $$;
do $$ begin
  begin insert into time_entries (client_id) values ('11111111-0000-0000-0000-000000000001'); raise exception 'LEAK: B clocked in';
  exception when insufficient_privilege then null; end;
end $$;
do $$ begin assert (select count(*) from audit_log) = 0, 'B must not read audit'; end $$;
select sign_requirement(id) from requirements; -- sees none, signs none

-- contractor A sees only X, clocks in/out, writes a note, cannot edit it
set test.uid = '00000000-0000-0000-0000-00000000000a';
do $$ begin assert (select count(*) from clients) = 1, 'A sees only assigned client'; end $$;
do $$ begin
  begin insert into time_entries (client_id) values ('11111111-0000-0000-0000-000000000001'); raise exception 'LEAK: unscheduled clock-in without reason';
  exception when insufficient_privilege then null; end;
end $$;
insert into time_entries (client_id, shift_id) select client_id, id from shifts;
select clock_out(id, null, null) from time_entries;
update time_entries set clock_in = now() - interval '9 h'; -- no update policy: 0 rows
do $$ begin assert (select clock_out is not null and clock_in > now() - interval '1 h' from time_entries), 'contractor edited time'; end $$;
insert into service_notes (time_entry_id, tasks_done, note) select id, 'bathing', 'fine' from time_entries;
do $$ begin assert (select count(*) from service_notes where note = 'fine') = 1; end $$;
update service_notes set note = 'changed'; -- no update policy: silently 0 rows
do $$ begin assert (select note from service_notes) = 'fine', 'contractor edited note'; end $$;
select sign_requirement(r.id) from requirements r;
do $$ begin assert (select completed_on from requirements where kind='signature') = current_date, 'A signs own item'; end $$;

-- A writes a T-Log for own client, not for Y; cannot edit it after
insert into tlogs (client_id, types, level, summary) values ('11111111-0000-0000-0000-000000000001', array['Health'], 'High', 'Fell, no injury');
do $$ begin
  begin insert into tlogs (client_id, types, summary) values ('11111111-0000-0000-0000-000000000002', array['General'], 'x'); raise exception 'LEAK: tlog for unassigned client';
  exception when insufficient_privilege then null; end;
end $$;
do $$ begin
  begin insert into tlogs (client_id, types, summary) values ('11111111-0000-0000-0000-000000000001', array['Gossip'], 'x'); raise exception 'LEAK: bad type';
  exception when check_violation then null; end;
end $$;
do $$ begin assert (select count(*) from rn_visits) = 0, 'contractor sees RN visits'; end $$;
do $$ begin
  begin insert into rn_visits (client_id, visit_on, kind) values ('11111111-0000-0000-0000-000000000001', current_date, 'Other'); raise exception 'LEAK: contractor RN visit';
  exception when insufficient_privilege then null; end;
end $$;

-- stranger (no invite) sees nothing
set test.uid = '00000000-0000-0000-0000-0000000000ff';
do $$ begin assert (select count(*) from binders) = 0 and (select count(*) from clients) = 0, 'stranger sees data'; end $$;

-- RN reviews; text stays locked
set test.uid = '00000000-0000-0000-0000-0000000000cc';
update service_notes set rn_reviewed_by = auth.uid(), rn_reviewed_at = now();
do $$ begin
  begin update service_notes set note = 'rewritten'; raise exception 'LEAK: signed note edited';
  exception when raise_exception then if sqlerrm like 'LEAK%' then raise; end if; end;
end $$;
do $$ begin assert (select count(*) from audit_log) = 0, 'RN must not read audit'; end $$;
update tlogs set reviewed_by = auth.uid(), reviewed_at = now();
do $$ begin assert (select reviewed_at is not null from tlogs), 'RN review tlog'; end $$;
insert into rn_visits (client_id, visit_on, kind, next_due_on) values ('11111111-0000-0000-0000-000000000001', current_date, 'Supervisory visit', current_date + 90);
update clients set care_plan = 'Bathing 3x/week' where full_name = 'Client X';
update clients set care_plan_approved_by = auth.uid(), care_plan_approved_at = now() where full_name = 'Client X';
update clients set care_plan = 'Bathing daily' where full_name = 'Client X';
do $$ begin assert (select care_plan_approved_at is null from clients where full_name = 'Client X'), 'edit must clear approval'; end $$;
reset role;
do $$ begin assert (select count(*) from audit_log where table_name = 'service_notes') >= 2, 'audit missing'; end $$;
select 'RLS TESTS PASSED' as result;
