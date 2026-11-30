-- One flow: a T-Log written at clock-out is tied to the visit (time entry) it came from.
set search_path = silver, public, extensions;

alter table tlogs add column time_entry_id uuid references time_entries;
create index on tlogs (time_entry_id);

create or replace function lock_tlog() returns trigger language plpgsql set search_path = silver, public as $$
begin
  if (new.client_id, new.entered_by, new.entered_at, new.types, new.level, new.summary, new.description, new.reporter, new.reported_on, new.files, new.time_entry_id)
     is distinct from (old.client_id, old.entered_by, old.entered_at, old.types, old.level, old.summary, old.description, old.reporter, old.reported_on, old.files, old.time_entry_id) then
    raise exception 'Submitted T-Logs cannot be edited; add a new T-Log instead';
  end if;
  return new;
end $$;

notify pgrst, 'reload schema';
