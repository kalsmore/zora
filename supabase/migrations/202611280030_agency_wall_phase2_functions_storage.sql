-- Mirrors production 20261128202853 agency_wall_phase2_functions_storage.
-- invites/auto-staff land in the invite's own agency
create or replace function silver.claim_invite() returns void language sql security definer set search_path to 'silver','public' as $$
  insert into staff (id, full_name, email, role, org_id)
  select u.id, i.full_name, u.email, i.role, i.org_id from auth.users u join invites i on lower(i.email) = lower(u.email)
  where u.id = auth.uid() and u.email_confirmed_at is not null and coalesce(u.raw_user_meta_data->>'self_signup','') <> 'true'
  on conflict (id) do nothing
$$;
create or replace function silver.handle_new_user() returns trigger language plpgsql security definer set search_path to 'silver','public' as $$
begin
  insert into staff (id, full_name, email, role, org_id)
  select new.id, i.full_name, new.email, i.role, i.org_id from invites i
  where lower(i.email) = lower(new.email) and new.email_confirmed_at is not null
    and coalesce(new.raw_user_meta_data->>'self_signup','') <> 'true'
  on conflict (id) do nothing;
  return new;
exception when others then
  return new;
end $$;
create or replace function silver.sign_requirement(rid uuid) returns void language sql security definer set search_path to 'silver','public' as $$
  update requirements set label = 'green', completed_on = current_date, completed_by = auth.uid(),
    due_on = case when frequency_months is not null then (current_date + make_interval(months => frequency_months))::date else due_on end
  where id = rid and org_id = silver.my_org() and assignee_id = auth.uid() and kind in ('signature','policy') and silver.my_role() is not null
$$;

-- files: managers only reach their own agency's folder (old ICC files have numeric folders)
drop policy if exists silver_evidence_mgr on storage.objects;
create policy silver_evidence_mgr on storage.objects for all to authenticated
  using (bucket_id = 'evidence' and silver.is_manager() and ((storage.foldername(name))[1] = silver.my_org()::text
    or (silver.my_org() = '11111111-1111-4111-8111-111111111111' and (storage.foldername(name))[1] ~ '^[0-9]+$')))
  with check (bucket_id = 'evidence' and silver.is_manager() and (storage.foldername(name))[1] = silver.my_org()::text);

-- Zova-Logs: managers see only their own agency's staff folders
drop policy if exists silver_tlog_read on storage.objects;
create policy silver_tlog_read on storage.objects for select to authenticated
  using (bucket_id = 'tlog' and silver.my_role() is not null and ((storage.foldername(name))[1] = auth.uid()::text
    or (silver.is_manager() and exists (select 1 from silver.staff s where s.id::text = (storage.foldername(name))[1] and s.org_id = silver.my_org()))));
