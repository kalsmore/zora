-- Safety: refuses to run unless this session said `set app.environment = 'demo';` first. Never run against production.
do $$ begin
  if coalesce(current_setting('app.environment', true), '') <> 'demo' then raise exception 'demo SQL is for a demo database only: set app.environment = ''demo'' first'; end if;
end $$;
-- Removes all demo rows (fixed ids starting de0000...). Audit log entries stay, by design.
set search_path = silver, public;
delete from service_notes where time_entry_id::text like 'de0000%';
delete from time_entries where id::text like 'de0000%';
delete from tlogs where id::text like 'de0000%';
delete from rn_visits where id::text like 'de0000%';
delete from shifts where id::text like 'de0000%';
update requirements set assignee_id = null where assignee_id::text like 'de0000%';
update requirements set completed_by = null where completed_by::text like 'de0000%';
delete from requirements where id::text like 'de0000%';
update clients set care_plan_approved_by = null where care_plan_approved_by::text like 'de0000%';
delete from clients where id::text like 'de0000%';
delete from staff where id::text like 'de0000%';
delete from briefings where body like '%[demo]%';
