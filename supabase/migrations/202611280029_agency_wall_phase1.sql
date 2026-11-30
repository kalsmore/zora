-- Mirrors the migration applied to production as 20261128201445 agency_wall_phase1.
insert into silver.orgs (id, name, owner_id, status)
select '11111111-1111-4111-8111-111111111111', 'Integrated Community Care', '8ec0cad7-048e-4b28-af52-582d95396d87', 'active'
where not exists (select 1 from silver.orgs where id = '11111111-1111-4111-8111-111111111111');

alter table silver.staff add column if not exists org_id uuid references silver.orgs(id);
update silver.staff set org_id = '11111111-1111-4111-8111-111111111111' where org_id is null;

create or replace function silver.my_org() returns uuid language sql stable security definer set search_path to 'silver','public'
as $$ select org_id from silver.staff where id = auth.uid() and active $$;

create or replace function silver.default_org() returns uuid language sql stable security definer set search_path to 'silver','public'
as $$ select coalesce(silver.my_org(), '11111111-1111-4111-8111-111111111111'::uuid) $$;

do $$
declare t text;
begin
  foreach t in array array['staff','agent_autonomy','agent_proposals','ai_actions','ai_trace','announcements','app_errors','app_links','audit_log','authorizations','binders','briefing_delivery','briefings','call_log','candidate_items','candidates','chat_log','clients','company_documents','family_updates','invites','invoices','messages','reminder_log','requirements','rn_visits','service_notes','settings','shifts','time_entries','tlogs','undo_log']
  loop
    execute format('alter table silver.%I add column if not exists org_id uuid references silver.orgs(id)', t);
    execute format('update silver.%I set org_id = %L where org_id is null', t, '11111111-1111-4111-8111-111111111111');
    execute format('alter table silver.%I alter column org_id set default silver.default_org()', t);
    execute format('alter table silver.%I alter column org_id set not null', t);
    execute format('create index if not exists %I on silver.%I (org_id)', t || '_org_idx', t);
    execute format('drop policy if exists org_wall on silver.%I', t);
    execute format('create policy org_wall on silver.%I as restrictive for all to authenticated using (org_id = silver.my_org()) with check (org_id = silver.my_org())', t);
  end loop;
end $$;

alter table silver.binders drop constraint binders_number_key; alter table silver.binders add constraint binders_org_number_key unique (org_id, number);
alter table silver.agent_proposals drop constraint agent_proposals_dedupe_key; alter table silver.agent_proposals add constraint agent_proposals_org_dedupe_key unique (org_id, dedupe);
alter table silver.settings drop constraint settings_pkey; alter table silver.settings add primary key (org_id, key);
alter table silver.agent_autonomy drop constraint agent_autonomy_pkey; alter table silver.agent_autonomy add primary key (org_id, kind);
