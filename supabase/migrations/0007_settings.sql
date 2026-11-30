-- White-label settings (assistant name, agency name). Anyone signed in can read; owner/admin can change.
create table silver.settings (key text primary key check (key in ('brand','agency')), value text not null check (length(value) between 1 and 60));
alter table silver.settings enable row level security;
create policy settings_read on silver.settings for select to authenticated using (true);
create policy settings_write on silver.settings for all to authenticated using (silver.my_role() in ('owner','admin')) with check (silver.my_role() in ('owner','admin'));
grant select, insert, update, delete on silver.settings to authenticated;
insert into silver.settings values ('brand', 'GR Management'), ('agency', 'Integrated Community Care');
notify pgrst, 'reload schema';
