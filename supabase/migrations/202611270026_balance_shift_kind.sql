alter table silver.agent_proposals drop constraint agent_proposals_kind_check;
alter table silver.agent_proposals add constraint agent_proposals_kind_check check (kind = any (array['reassign_shift','balance_shift','remind_note','remind_credential','binder_review','send_email','remind_clockout','fix_clockout','command']));
do $$ begin
  if exists (select 1 from pg_constraint where conname='agent_autonomy_kind_check' and conrelid='silver.agent_autonomy'::regclass) then
    alter table silver.agent_autonomy drop constraint agent_autonomy_kind_check;
    alter table silver.agent_autonomy add constraint agent_autonomy_kind_check check (kind = any (array['reassign_shift','balance_shift','remind_note','remind_credential','binder_review','send_email','remind_clockout','fix_clockout']));
  end if;
end $$;
insert into silver.agent_autonomy(kind,mode) values ('balance_shift','auto') on conflict (kind) do update set mode='auto';
