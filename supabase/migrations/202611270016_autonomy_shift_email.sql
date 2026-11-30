alter table silver.agent_autonomy drop constraint agent_autonomy_kind_check;
alter table silver.agent_autonomy add constraint agent_autonomy_kind_check check (kind in ('remind_note','remind_credential','remind_clockout','binder_review','reassign_shift','send_email'));
insert into silver.agent_autonomy(kind, mode) values ('reassign_shift','auto'),('send_email','auto') on conflict (kind) do update set mode='auto';
