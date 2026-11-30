alter table silver.agent_proposals drop constraint agent_proposals_kind_check;
alter table silver.agent_proposals add constraint agent_proposals_kind_check check (kind in ('reassign_shift','remind_note','remind_credential','binder_review','send_email','remind_clockout','fix_clockout','command'));
