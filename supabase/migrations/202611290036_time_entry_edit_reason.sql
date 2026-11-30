-- Anyone other than the staff member changing recorded clock times must give a reason; the first values are kept.
alter table silver.time_entries
  add column original_clock_in timestamptz,
  add column original_clock_out timestamptz,
  add column edit_reason text check (length(edit_reason) <= 500),
  add column edited_by uuid,
  add column edited_at timestamptz;

create function silver.time_entry_edit() returns trigger language plpgsql security definer set search_path to 'silver', 'public' as $$
begin
  if auth.uid() is null then return new; end if; -- server jobs
  new.original_clock_in := old.original_clock_in; new.original_clock_out := old.original_clock_out; new.edited_by := old.edited_by; new.edited_at := old.edited_at; -- history cannot be rewritten
  if new.clock_in is distinct from old.clock_in or new.clock_out is distinct from old.clock_out then
    if old.clock_out is not null or auth.uid() <> old.staff_id then -- the staff member closing their own open visit is the normal path
      if length(btrim(coalesce(new.edit_reason, ''))) < 5 or new.edit_reason is not distinct from old.edit_reason then raise exception 'a reason is required to change recorded times'; end if;
      if new.clock_out > now() + interval '5 minutes' then raise exception 'clock-out cannot be in the future'; end if;
      if new.clock_out <= new.clock_in then raise exception 'clock-out must be after clock-in'; end if;
      new.original_clock_in := coalesce(old.original_clock_in, old.clock_in);
      new.original_clock_out := coalesce(old.original_clock_out, old.clock_out);
      new.edited_by := auth.uid(); new.edited_at := now();
    end if;
  end if;
  return new;
end $$;
create trigger time_entry_edit before update on silver.time_entries for each row execute function silver.time_entry_edit();
