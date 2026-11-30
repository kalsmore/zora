create table silver.agent_proposals (
  id uuid primary key default gen_random_uuid(),
  at timestamptz not null default now(),
  dedupe text not null unique,
  kind text not null check (kind in ('reassign_shift','remind_note','remind_credential')),
  title text not null, detail text not null default '',
  payload jsonb not null default '{}',
  status text not null default 'pending' check (status in ('pending','approved','rejected','failed')),
  result text, decided_by uuid, decided_at timestamptz
);
alter table silver.agent_proposals enable row level security;
create policy agent_mgr on silver.agent_proposals for select using (silver.is_manager());
revoke all on silver.agent_proposals from public, anon, authenticated;
grant select on silver.agent_proposals to authenticated;
grant all on silver.agent_proposals to service_role;
create trigger audit_agent_proposals after insert or update or delete on silver.agent_proposals for each row execute function silver.audit();
