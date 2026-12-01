-- Backend audit 2026-12-01 (S1). A caregiver must never hold two visits at the same time.
-- Before this, only the app checked (Coverage, open-shift approval, AI cover, undo), as read-then-write: two people
-- assigning at the same moment could both pass. The database now refuses the overlap for every writer, the server included.
-- A per-caregiver transaction lock makes concurrent writers wait for each other, so the second one sees the first.
-- Existing rows are not touched or re-checked; only new inserts and changes to who/when are.
-- Undo: drop trigger shift_no_overlap on silver.shifts; drop function silver.shift_no_overlap();
create or replace function silver.shift_no_overlap() returns trigger language plpgsql security definer set search_path to 'silver', 'public' as $$
begin
  if new.staff_id is null then return new; end if;
  perform pg_advisory_xact_lock(hashtextextended('shift:' || new.staff_id::text, 0));
  if exists (
    select 1 from silver.shifts s
    where s.staff_id = new.staff_id and s.id <> new.id and s.org_id = new.org_id
      and s.starts_at < new.ends_at and s.ends_at > new.starts_at
  ) then
    raise exception 'that caregiver already has a visit at that time' using errcode = '23P01'; -- exclusion_violation
  end if;
  return new;
end $$;
revoke execute on function silver.shift_no_overlap() from public, anon, authenticated;

drop trigger if exists shift_no_overlap on silver.shifts;
create trigger shift_no_overlap before insert or update of staff_id, starts_at, ends_at on silver.shifts
  for each row execute function silver.shift_no_overlap();
