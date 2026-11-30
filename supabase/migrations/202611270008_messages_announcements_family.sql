-- Office messages, announcements, family-update drafts. Reads by RLS; writes through server actions (service role) after a role check.
create table silver.messages (
  id uuid primary key default gen_random_uuid(),
  thread_id uuid not null default gen_random_uuid(),
  staff_id uuid not null references silver.staff(id),
  subject text not null,
  body text not null check (length(body) <= 2000),
  from_office boolean not null default false,
  created_at timestamptz not null default now(),
  read_at timestamptz
);
create table silver.announcements (
  id uuid primary key default gen_random_uuid(),
  title text not null check (length(title) <= 120),
  body text not null check (length(body) <= 2000),
  posted_by uuid references silver.staff(id),
  created_at timestamptz not null default now()
);
-- Drafts and a "shared" mark only. Nothing is sent to a family from this table.
create table silver.family_updates (
  id uuid primary key default gen_random_uuid(),
  client_id uuid not null references silver.clients(id),
  body text not null check (length(body) <= 1500),
  status text not null default 'draft' check (status in ('draft','shared')),
  created_by uuid references silver.staff(id),
  created_at timestamptz not null default now()
);
alter table silver.messages enable row level security;
alter table silver.announcements enable row level security;
alter table silver.family_updates enable row level security;
revoke all on silver.messages, silver.announcements, silver.family_updates from public, anon, authenticated;
grant select on silver.messages, silver.announcements, silver.family_updates to authenticated;
grant all on silver.messages, silver.announcements, silver.family_updates to service_role;
create policy msg_read on silver.messages for select using (silver.is_manager() or staff_id = auth.uid());
create policy ann_read on silver.announcements for select using (true);
create policy fam_mgr on silver.family_updates for select using (silver.is_manager());
create trigger audit_messages after insert or update or delete on silver.messages for each row execute function silver.audit();
create trigger audit_announcements after insert or update or delete on silver.announcements for each row execute function silver.audit();
create trigger audit_family_updates after insert or update or delete on silver.family_updates for each row execute function silver.audit();

-- Fictional demo rows.
do $$
declare s uuid[]; c uuid[]; begin
  select array_agg(id order by full_name) into s from (select id, full_name from silver.staff where role='contractor' and active order by full_name limit 3) x;
  select array_agg(id order by full_name) into c from (select id, full_name from silver.clients where active order by full_name limit 2) y;
  if array_length(s,1) >= 2 then
    insert into silver.messages (staff_id, subject, body, from_office, created_at) values
      (s[1], 'Car trouble', 'Heads up, my car is in the shop. I might need to call out tomorrow morning; will confirm by 7:30.', false, now() - interval '3 hours'),
      (s[2], 'Swap request Saturday', 'Could someone cover my Saturday evening visit? I have a family event.', false, now() - interval '1 day');
  end if;
  insert into silver.announcements (title, body) values
    ('Winter driving reminder', 'Leave 15 extra minutes for visits this week. Call the office if roads are unsafe; do not drive through it.'),
    ('Handbook acknowledgment due', 'Everyone signs the updated handbook acknowledgment by Friday. It takes two minutes.');
  if array_length(c,1) >= 1 then
    insert into silver.family_updates (client_id, body, status) values
      (c[1], 'Had a good week. Ate well, took a short walk each afternoon, and enjoyed a visit from a neighbor.', 'draft');
  end if;
end $$;
