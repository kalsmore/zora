-- Allow the "briefing didn't run" alert in the reminder log, and a "capped" outcome in the AI trace.
alter table silver.reminder_log drop constraint reminder_log_kind_check;
alter table silver.reminder_log add constraint reminder_log_kind_check check (kind in ('shift_start','missed_clock_out','briefing_missing'));
alter table silver.ai_trace drop constraint ai_trace_outcome_check;
alter table silver.ai_trace add constraint ai_trace_outcome_check check (outcome in ('accepted','rejected','error','none','capped'));
