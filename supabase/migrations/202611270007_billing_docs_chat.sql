-- Billing drafts, company documents, AI chat/workflow log. Managers read; writes go through server actions (service role) after a role check.
create table silver.invoices (
  id uuid primary key default gen_random_uuid(),
  client_id uuid not null references silver.clients(id),
  period_start date not null, period_end date not null,
  hours numeric(7,2) not null default 0,
  amount_cents integer not null check (amount_cents >= 0),
  status text not null default 'draft' check (status in ('draft','sent','paid')),
  created_at timestamptz not null default now(),
  unique (client_id, period_start, period_end)
);
create table silver.company_documents (
  id uuid primary key default gen_random_uuid(),
  title text not null, category text not null default 'General',
  path text not null, size_bytes integer,
  uploaded_by uuid references silver.staff(id), created_at timestamptz not null default now()
);
-- What the assistant actually did: workflow runs. No names, no text from clients.
create table silver.ai_actions (
  id bigint generated always as identity primary key,
  at timestamptz not null default now(),
  kind text not null, summary text not null, needs_you boolean not null default false
);
-- One row per chat question: counts and timing only, never the question or answer.
create table silver.chat_log (
  id bigint generated always as identity primary key,
  at timestamptz not null default now(),
  tab text not null, ms integer not null, outcome text not null, in_tokens integer, out_tokens integer
);
alter table silver.invoices enable row level security;
alter table silver.company_documents enable row level security;
alter table silver.ai_actions enable row level security;
alter table silver.chat_log enable row level security;
revoke all on silver.invoices, silver.company_documents, silver.ai_actions, silver.chat_log from public, anon, authenticated;
grant select on silver.invoices, silver.company_documents, silver.ai_actions to authenticated;
grant all on silver.invoices, silver.company_documents, silver.ai_actions, silver.chat_log to service_role;
grant usage on all sequences in schema silver to service_role;
create policy invoices_mgr on silver.invoices for select using (silver.is_manager());
create policy docs_mgr on silver.company_documents for select using (silver.is_manager());
create policy actions_mgr on silver.ai_actions for select using (silver.is_manager());
create trigger audit_invoices after insert or update or delete on silver.invoices for each row execute function silver.audit();
create trigger audit_company_documents after insert or update or delete on silver.company_documents for each row execute function silver.audit();
insert into storage.buckets (id, name, public, file_size_limit) values ('company-docs', 'company-docs', false, 10485760) on conflict (id) do nothing;

-- Fictional demo invoices (this database holds only fictional records): $1,850.14 outstanding.
do $$
declare c uuid[]; begin
  select array_agg(id order by full_name) into c from (select id, full_name from silver.clients order by full_name limit 5) x;
  if array_length(c,1) >= 5 then
    insert into silver.invoices (client_id, period_start, period_end, hours, amount_cents, status) values
      (c[1], current_date-28, current_date-15, 34.5, 84250, 'sent'),
      (c[2], current_date-28, current_date-15, 25.0, 61200, 'sent'),
      (c[3], current_date-28, current_date-15, 16.0, 39564, 'sent'),
      (c[4], current_date-28, current_date-15, 22.0, 52800, 'paid'),
      (c[5], current_date-28, current_date-15, 19.5, 47320, 'paid');
  end if;
end $$;
