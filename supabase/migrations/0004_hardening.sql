-- Signed-out visitors can't call any Silver Vert function; pin is_manager's search path.
alter function silver.is_manager() set search_path = silver, public;
revoke execute on all functions in schema silver from public, anon;
alter default privileges in schema silver revoke execute on functions from public, anon;

-- This trigger sits on the shared auth.users table: it must never block another app's sign-up.
create or replace function silver.handle_new_user() returns trigger language plpgsql security definer set search_path = silver, public as $$
begin
  insert into staff (id, full_name, email, role)
  select new.id, i.full_name, new.email, i.role from invites i where lower(i.email) = lower(new.email)
  on conflict (id) do nothing;
  return new;
exception when others then
  return new;
end $$;
revoke execute on function silver.handle_new_user() from public, anon, authenticated;
