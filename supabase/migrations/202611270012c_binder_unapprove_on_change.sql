-- Applied live as 20261127191716 binder_unapprove_on_change but never saved to the repo; restored here.
create function silver.binder_unapprove() returns trigger language plpgsql security definer set search_path = silver, public as $$
begin
  update silver.binders set approved_at = null, approved_by = null where id = coalesce(new.binder_id, old.binder_id) and approved_at is not null;
  return coalesce(new, old);
end $$;
revoke execute on function silver.binder_unapprove() from public, anon, authenticated;
create trigger requirements_unapprove after insert or update or delete on silver.requirements for each row execute function silver.binder_unapprove();
