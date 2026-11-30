-- App errors (no client data: message, path, digest only), undo log for deleted/reassigned visits, caregiver home city for matching.
create table if not exists silver.app_errors (id uuid primary key default gen_random_uuid(), at timestamptz not null default now(), path text, message text, digest text);
create table if not exists silver.undo_log (id uuid primary key default gen_random_uuid(), at timestamptz not null default now(), kind text not null check (kind in ('shift_deleted','shift_reassigned')), shift_id uuid not null, data jsonb not null, done_at timestamptz);
alter table silver.app_errors enable row level security;
alter table silver.undo_log enable row level security;
alter table silver.staff add column if not exists city text;
create index if not exists ix_undo_log_at on silver.undo_log (at desc);
