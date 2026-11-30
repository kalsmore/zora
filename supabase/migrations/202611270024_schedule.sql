-- Hands-off schedule: Supabase calls the app every 15 minutes (full audit) and once a day (audit + report email).
-- The shared secret lives in a table nobody but the server can read, so nothing has to be set in Vercel.
create table if not exists silver.sched_secret (secret text not null);
alter table silver.sched_secret enable row level security;
revoke all on silver.sched_secret from anon, authenticated;
insert into silver.sched_secret select replace(gen_random_uuid()::text || gen_random_uuid()::text, '-', '') where not exists (select 1 from silver.sched_secret);

select cron.unschedule(jobname) from cron.job where jobname in ('zovavera-agent', 'zovavera-daily');
select cron.schedule('zovavera-agent', '*/15 * * * *', $$ select net.http_get(url := 'https://silver-vert-delta.vercel.app/api/agent', headers := jsonb_build_object('authorization', 'Bearer ' || (select secret from silver.sched_secret limit 1)), timeout_milliseconds := 55000) $$);
select cron.schedule('zovavera-daily', '0 13 * * *', $$ select net.http_get(url := 'https://silver-vert-delta.vercel.app/api/briefing', headers := jsonb_build_object('authorization', 'Bearer ' || (select secret from silver.sched_secret limit 1)), timeout_milliseconds := 55000) $$);
