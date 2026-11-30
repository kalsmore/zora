-- One row per AI briefing attempt: cost and failures at a glance. Never stores prompts, text or names.
create table silver.ai_trace (
  id bigint generated always as identity primary key,
  at timestamptz not null default now(),
  provider text not null,
  model text,
  ms integer not null,
  outcome text not null check (outcome in ('accepted','rejected','error','none')),
  in_tokens integer,
  out_tokens integer
);
alter table silver.ai_trace enable row level security;
revoke all on silver.ai_trace from public, anon, authenticated;
grant select, insert on silver.ai_trace to service_role;
