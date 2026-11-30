-- AI supervisor (2026-11-30): activity notes, incidents and daily summaries per agency, plus a settings fix.
-- Rollback: drop table silver.ai_notes; then restore the two settings constraints below to their 0018 / 0007 form.

-- 1. Settings. The agent's own bookkeeping keys (agent_last_run, alert_hash, alert_slot) and the phone-call record (retell_seen:<call>) were never allowed, so
--    every write was rejected and ignored: "least recently served first" never worked and alert emails were not held back.
--    Names shown on screen keep their 60-character limit; internal values may be longer (alert_hash is a list of ids).
alter table silver.settings drop constraint if exists settings_key_check;
alter table silver.settings add constraint settings_key_check check (key in (
  'brand','agency','owner_email',
  'agent_last_run','alert_hash','alert_slot',
  'supervisor','supervisor_seen','supervisor_daily')
  or key ~ '^retell_seen:[A-Za-z0-9_-]{1,100}$'); -- one row per phone call, so a repeated Retell webhook is a duplicate (23505), not a refusal
alter table silver.settings drop constraint if exists settings_value_check;
alter table silver.settings add constraint settings_value_check check (
  length(value) >= 1 and length(value) <= case when key in ('brand','agency') then 60 else 4000 end);

-- 2. What the supervisor writes down. Counts, statuses and ids only: record contents never go in here (see lib/supervisor.ts).
create table silver.ai_notes (
  id uuid primary key default gen_random_uuid(),
  org_id uuid not null default silver.default_org() references silver.orgs(id),
  at timestamptz not null default now(),
  kind text not null check (kind in ('activity','incident','daily')),
  severity text not null default 'info' check (severity in ('info','warn','high')),
  status text not null default 'noted' check (status in ('noted','open','resolved')),
  dedupe text not null check (length(dedupe) between 1 and 200),
  title text not null check (length(title) between 1 and 200),
  body text not null check (length(body) between 1 and 4000),
  metrics jsonb not null default '{}'::jsonb,
  actor uuid references silver.staff(id),             -- the person an incident is about (shown to the owner; never sent to the AI)
  notified_at timestamptz,
  resolved_at timestamptz,
  resolved_by uuid references silver.staff(id),
  resolution text check (length(resolution) <= 500),
  unique (org_id, dedupe)
);
create index on silver.ai_notes (org_id, at desc);

-- 3. Agency wall; the owner and admins read (security incidents are theirs); only the server writes.
alter table silver.ai_notes enable row level security;
create policy org_wall on silver.ai_notes as restrictive for all to authenticated using (org_id = silver.my_org()) with check (org_id = silver.my_org());
create policy ai_notes_admin_read on silver.ai_notes for select to authenticated using (silver.my_role() in ('owner','admin'));
revoke all on silver.ai_notes from anon, public;
revoke insert, update, delete on silver.ai_notes from authenticated;
grant select on silver.ai_notes to authenticated;
grant all on silver.ai_notes to service_role;
create trigger fk_same_org before insert or update on silver.ai_notes for each row execute function silver.fk_same_org();
create trigger audit_ai_notes after insert or update or delete on silver.ai_notes for each row execute function silver.audit();
