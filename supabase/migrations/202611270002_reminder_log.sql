-- One row per text sent, so a 15-minute cron never texts the same person twice.
create table silver.reminder_log (
  kind text not null check (kind in ('shift_start','missed_clock_out')),
  ref_id uuid not null,
  sent_at timestamptz not null default now(),
  primary key (kind, ref_id)
);
alter table silver.reminder_log enable row level security;
revoke all on silver.reminder_log from public, anon, authenticated;
grant select, insert on silver.reminder_log to service_role;
