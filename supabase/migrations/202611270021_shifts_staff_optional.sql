-- A truly open shift has no caregiver yet.
alter table silver.shifts alter column staff_id drop not null;
