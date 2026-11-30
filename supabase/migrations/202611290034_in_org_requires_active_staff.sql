-- A removed or deactivated person no longer counts as a member of their agency's workspace, even while their login token is still valid.
create or replace function silver.in_org(o uuid) returns boolean language sql stable security definer set search_path to 'silver','public'
as $$ select exists (
  select 1 from silver.org_members m join silver.staff s on s.id = m.user_id and s.active and s.org_id = m.org_id
  where m.org_id = o and m.user_id = auth.uid()) $$;
