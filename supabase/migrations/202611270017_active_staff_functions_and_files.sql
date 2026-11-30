-- Deactivated staff must lose privileged functions and file reads, not only table access.
create or replace function silver.clock_out(eid uuid, lat double precision, lng double precision) returns void language sql security definer set search_path to 'silver','public' as $$
  update time_entries set clock_out = now(), out_lat = lat, out_lng = lng where id = eid and staff_id = auth.uid() and clock_out is null and silver.my_role() is not null
$$;
create or replace function silver.sign_requirement(rid uuid) returns void language sql security definer set search_path to 'silver','public' as $$
  update requirements set label = 'green', completed_on = current_date, completed_by = auth.uid(),
    due_on = case when frequency_months is not null then (current_date + make_interval(months => frequency_months))::date else due_on end
  where id = rid and assignee_id = auth.uid() and kind in ('signature','policy') and silver.my_role() is not null
$$;
create or replace function silver.set_my_phone(p text, consent boolean) returns void language sql security definer set search_path to 'silver','pg_temp' as $$
  update staff set phone = nullif(trim(p), ''),
         sms_consent_at = case when consent and nullif(trim(p), '') is not null then coalesce(sms_consent_at, now()) else null end
   where id = auth.uid() and silver.my_role() is not null
$$;
-- Read log: only active staff, only known record types (the id is still caller-supplied, the actor is not).
create or replace function silver.log_read(t text, rid text) returns void language sql security definer set search_path to 'silver','public' as $$
  insert into audit_log (action, table_name, row_id) select 'read', t, rid
   where silver.my_role() is not null and t in ('clients','staff','tlogs','service_notes','requirements','time_entries')
$$;
alter policy silver_tlog_read on storage.objects using (bucket_id = 'tlog' and silver.my_role() is not null and (silver.is_manager() or (storage.foldername(name))[1] = auth.uid()::text));
