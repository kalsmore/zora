-- Owner role can only be granted or changed by an owner (service role / no signed-in user is exempt).
create or replace function silver.guard_owner_role() returns trigger language plpgsql security definer set search_path to 'silver','public' as $$
begin
  if auth.uid() is null or coalesce(silver.my_role()::text,'') = 'owner' then return new; end if;
  if tg_op = 'INSERT' and new.role::text = 'owner' then raise exception 'Only an owner can create an owner'; end if;
  if tg_op = 'UPDATE' and (new.role::text = 'owner' or old.role::text = 'owner') and new.role is distinct from old.role then raise exception 'Only an owner can change the owner role'; end if;
  return new;
end $$;
drop trigger if exists guard_owner_staff on silver.staff;
create trigger guard_owner_staff before update on silver.staff for each row execute function silver.guard_owner_role();
drop trigger if exists guard_owner_invites on silver.invites;
create trigger guard_owner_invites before insert or update on silver.invites for each row execute function silver.guard_owner_role();

-- Review fields are set by the database, and only an RN or owner can set them.
create or replace function silver.guard_tlog_review() returns trigger language plpgsql set search_path to 'silver','public' as $$
begin
  if auth.uid() is null then return new; end if;
  if tg_op = 'INSERT' then new.reviewed_by := null; new.reviewed_at := null; new.review_comment := null; return new; end if;
  if (new.reviewed_by, new.reviewed_at, new.review_comment) is distinct from (old.reviewed_by, old.reviewed_at, old.review_comment) then
    if coalesce(silver.my_role()::text,'') not in ('rn','owner') then raise exception 'Only an RN or owner can review'; end if;
    new.reviewed_by := auth.uid(); new.reviewed_at := now();
  end if;
  return new;
end $$;
drop trigger if exists guard_tlog_review on silver.tlogs;
create trigger guard_tlog_review before insert or update on silver.tlogs for each row execute function silver.guard_tlog_review();

create or replace function silver.guard_note_review() returns trigger language plpgsql set search_path to 'silver','public' as $$
begin
  if auth.uid() is null then return new; end if;
  if tg_op = 'INSERT' then new.rn_reviewed_by := null; new.rn_reviewed_at := null; new.rn_comment := null; return new; end if;
  if (new.rn_reviewed_by, new.rn_reviewed_at, new.rn_comment) is distinct from (old.rn_reviewed_by, old.rn_reviewed_at, old.rn_comment) then
    if coalesce(silver.my_role()::text,'') not in ('rn','owner') then raise exception 'Only an RN or owner can review'; end if;
    new.rn_reviewed_by := auth.uid(); new.rn_reviewed_at := now();
  end if;
  return new;
end $$;
drop trigger if exists guard_note_review on silver.service_notes;
create trigger guard_note_review before insert or update on silver.service_notes for each row execute function silver.guard_note_review();

-- Report exports are recorded too.
create or replace function silver.log_read(t text, rid text) returns void language sql security definer set search_path to 'silver','public' as $$
  insert into audit_log (action, table_name, row_id) select 'read', t, rid
   where silver.my_role() is not null and (t in ('clients','staff','tlogs','service_notes','requirements','time_entries') or t ~ '^export:[a-z0-9_-]{1,40}$')
$$;
