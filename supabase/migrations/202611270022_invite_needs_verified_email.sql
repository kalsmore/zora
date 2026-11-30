-- An invite is only claimed by someone who proved they own the email (clicked the link / signed in with Google),
-- never by a self-serve /start signup or an unconfirmed account.
create or replace function silver.handle_new_user() returns trigger language plpgsql security definer set search_path to 'silver','public' as $$
begin
  insert into staff (id, full_name, email, role)
  select new.id, i.full_name, new.email, i.role from invites i
  where lower(i.email) = lower(new.email) and new.email_confirmed_at is not null
    and coalesce(new.raw_user_meta_data->>'self_signup','') <> 'true'
  on conflict (id) do nothing;
  return new;
exception when others then
  return new;
end $$;

create or replace function silver.claim_invite() returns void language sql security definer set search_path to 'silver','public' as $$
  insert into staff (id, full_name, email, role)
  select u.id, i.full_name, u.email, i.role from auth.users u join invites i on lower(i.email) = lower(u.email)
  where u.id = auth.uid() and u.email_confirmed_at is not null and coalesce(u.raw_user_meta_data->>'self_signup','') <> 'true'
  on conflict (id) do nothing
$$;
