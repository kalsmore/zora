-- Applied live: let the owner choose automatic handling of binder flags.
alter table silver.agent_autonomy drop constraint agent_autonomy_kind_check;
alter table silver.agent_autonomy add constraint agent_autonomy_kind_check check (kind in ('remind_note','remind_credential','remind_clockout','binder_review'));
insert into silver.agent_autonomy(kind, mode) values ('binder_review','ask') on conflict (kind) do nothing;
