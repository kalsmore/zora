alter table silver.settings drop constraint settings_key_check;
alter table silver.settings add constraint settings_key_check check (key in ('brand','agency','owner_email'));
-- owner_email row is set per agency (Settings), not in migrations.
