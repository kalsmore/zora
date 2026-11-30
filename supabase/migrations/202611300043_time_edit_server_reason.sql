-- Backend audit B5. Clock times are a pay and EVV record. Before this, a change made with no signed-in user (the server,
-- e.g. an approved AI "close the clock-out") skipped the rule entirely: no reason, no original time kept. Now only the
-- staff member closing their own open visit changes times without a reason; everyone else, the server included, must
-- give one, and the first recorded value is always kept.
-- Undo: re-run the function from 202611290036_time_entry_edit_reason.sql.
create or replace function silver.time_entry_edit() returns trigger language plpgsql security definer set search_path to 'silver', 'public' as $$
begin
  new.original_clock_in := old.original_clock_in; new.original_clock_out := old.original_clock_out; new.edited_by := old.edited_by; new.edited_at := old.edited_at; -- history cannot be rewritten
  if new.clock_in is distinct from old.clock_in or new.clock_out is distinct from old.clock_out then
    if not (auth.uid() is not null and auth.uid() = old.staff_id and old.clock_out is null) then
      if length(btrim(coalesce(new.edit_reason, ''))) < 5 or new.edit_reason is not distinct from old.edit_reason then raise exception 'a reason is required to change recorded times'; end if;
      if new.clock_out > now() + interval '5 minutes' then raise exception 'clock-out cannot be in the future'; end if;
      if new.clock_out <= new.clock_in then raise exception 'clock-out must be after clock-in'; end if;
      new.original_clock_in := coalesce(old.original_clock_in, old.clock_in);
      new.original_clock_out := coalesce(old.original_clock_out, old.clock_out);
      new.edited_by := auth.uid(); new.edited_at := now(); -- edited_by is empty when the server made the change
    end if;
  end if;
  return new;
end $$;
revoke execute on function silver.time_entry_edit() from public, anon, authenticated;
