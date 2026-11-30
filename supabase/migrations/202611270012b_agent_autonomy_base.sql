-- Applied live as 20261127193820 agent_autonomy but never saved to the repo; restored here so a clean replay works.
create table silver.agent_autonomy (
  kind text primary key check (kind in ('remind_note','remind_credential','remind_clockout')),
  mode text not null default 'ask' check (mode in ('ask','auto'))
);
insert into silver.agent_autonomy (kind) values ('remind_note'),('remind_credential'),('remind_clockout');
alter table silver.agent_autonomy enable row level security;
create policy autonomy_mgr on silver.agent_autonomy for select using (silver.is_manager());
revoke all on silver.agent_autonomy from public, anon, authenticated;
grant select on silver.agent_autonomy to authenticated;
grant all on silver.agent_autonomy to service_role;
create trigger audit_agent_autonomy after insert or update or delete on silver.agent_autonomy for each row execute function silver.audit();
