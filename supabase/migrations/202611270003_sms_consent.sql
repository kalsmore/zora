-- Each person sets their own mobile number and agrees to texts. Texts go only to people with a consent time.
alter table silver.staff add column sms_consent_at timestamptz;
comment on column silver.staff.sms_consent_at is 'PII: when this person agreed to receive texts';

create function silver.set_my_phone(p text, consent boolean) returns void
language sql security definer set search_path = silver, pg_temp as $$
  update staff
     set phone = nullif(trim(p), ''),
         sms_consent_at = case when consent and nullif(trim(p), '') is not null then coalesce(sms_consent_at, now()) else null end
   where id = auth.uid()
$$;
revoke all on function silver.set_my_phone(text, boolean) from public, anon;
grant execute on function silver.set_my_phone(text, boolean) to authenticated;
