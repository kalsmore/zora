-- Mirrors production 20261128205736 hardening_functions_billing_autonomy.
-- only the functions the app calls stay callable, and only by signed-in users
revoke execute on all functions in schema silver from public, anon;
revoke execute on function silver.audit(), silver.fk_same_org(), silver.owner_guard(), silver.binder_unapprove(), silver.handle_new_user(), silver.make_slug(text) from authenticated;
grant execute on all functions in schema silver to service_role;
grant execute on function silver.claim_invite(), silver.clock_out(uuid, double precision, double precision), silver.in_org(uuid), silver.log_read(text, text), silver.my_org(), silver.my_role(), silver.set_my_phone(text, boolean), silver.sign_requirement(uuid), silver.default_org() to authenticated;
do $$ begin if exists (select 1 from pg_proc where pronamespace='silver'::regnamespace and proname='is_manager') then execute 'grant execute on function silver.is_manager() to authenticated'; end if; end $$;
alter function silver.make_slug(text) set search_path = silver, pg_temp;

-- billing: ignore a Stripe event older than one already applied
alter table silver.orgs add column if not exists stripe_event_at timestamptz;

-- the AI asks first before moving visits or sending email
update silver.agent_autonomy set mode = 'ask' where kind in ('reassign_shift','balance_shift','send_email') and mode <> 'ask';
