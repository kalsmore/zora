-- AI stress test: six deliberately broken situations, all ids start with 7e570000 so cleanup is exact.
-- Run the seed, press "Run the agent now" on /agent, then run the cleanup block at the bottom.
insert into silver.staff(id,full_name,email,role,active) values ('7e570000-0000-0000-0000-000000000099','TEST Dee Inactive','test-dee@example.invalid','contractor',false) on conflict do nothing;
insert into silver.shifts(id,client_id,staff_id,starts_at,ends_at) values
('7e570000-0000-0000-0000-0000000000a1','de000000-0000-0000-0000-0000000000c1','de000000-0000-0000-0000-000000000001',now()-interval '45 min',now()+interval '3 hours'),   -- no-show
('7e570000-0000-0000-0000-0000000000b1','de000000-0000-0000-0000-0000000000c2','7e570000-0000-0000-0000-000000000099',now()+interval '20 hours',now()+interval '24 hours'), -- inactive caregiver
('7e570000-0000-0000-0000-0000000000c1','de000000-0000-0000-0000-0000000000c3','de000000-0000-0000-0000-000000000004',now()-interval '8 hours',now()-interval '4 hours'),   -- forgot to clock out
('7e570000-0000-0000-0000-0000000000d1','de000000-0000-0000-0000-0000000000c4','de000000-0000-0000-0000-000000000003',now()-interval '34 hours',now()-interval '30 hours'); -- no Zova-Log
insert into silver.time_entries(id,shift_id,staff_id,client_id,clock_in,clock_out) values
('7e570000-0000-0000-0000-0000000000c2','7e570000-0000-0000-0000-0000000000c1','de000000-0000-0000-0000-000000000004','de000000-0000-0000-0000-0000000000c3',now()-interval '8 hours',null),
('7e570000-0000-0000-0000-0000000000d2','7e570000-0000-0000-0000-0000000000d1','de000000-0000-0000-0000-000000000003','de000000-0000-0000-0000-0000000000c4',now()-interval '34 hours',now()-interval '30 hours');
insert into silver.requirements(id,binder_id,title,kind,label,assignee_id,due_on) values
('7e570000-0000-0000-0000-0000000000e1',24,'TEST: CPR certification renewal','document','yellow','de000000-0000-0000-0000-000000000002',(current_date+5)),
('7e570000-0000-0000-0000-0000000000f1',24,'TEST: Annual fire drill record','document','yellow',null,(current_date-20));

-- CLEANUP
-- delete from silver.agent_proposals where title ~ 'TEST' or payload::text ~ '7e570000';
-- delete from silver.time_entries where id::text like '7e570000%';
-- delete from silver.shifts where id::text like '7e570000%';
-- delete from silver.requirements where id::text like '7e570000%';
-- delete from silver.staff where id::text like '7e570000%';
