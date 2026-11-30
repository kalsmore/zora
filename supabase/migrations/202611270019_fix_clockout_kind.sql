alter table silver.agent_proposals drop constraint agent_proposals_kind_check;
alter table silver.agent_proposals add constraint agent_proposals_kind_check check (kind in ('reassign_shift','remind_note','remind_credential','binder_review','send_email','remind_clockout','fix_clockout'));
alter table silver.agent_autonomy drop constraint agent_autonomy_kind_check;
alter table silver.agent_autonomy add constraint agent_autonomy_kind_check check (kind in ('remind_note','remind_credential','remind_clockout','binder_review','reassign_shift','send_email','fix_clockout'));
insert into silver.agent_autonomy(kind,mode) values ('fix_clockout','ask') on conflict (kind) do nothing;
