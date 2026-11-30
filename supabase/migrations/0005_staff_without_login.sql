-- Staff profiles no longer require a login account (demo staff, or staff who never sign in).
alter table silver.staff drop constraint staff_id_fkey;
alter table silver.staff alter column id set default gen_random_uuid();
