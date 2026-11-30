-- Review fix: inactive staff lose database access at once, and a past shift only opens a client for 14 days.
-- my_role() returns null unless the staff row is active, so `my_role() is not null` is the "still employed" check.
alter policy clients_assigned on silver.clients using (silver.my_role() is not null and exists (
  select 1 from silver.shifts s where s.client_id = clients.id and s.staff_id = auth.uid() and s.ends_at > now() - interval '14 days'));
alter policy shifts_own on silver.shifts using (silver.my_role() is not null and staff_id = auth.uid());
alter policy req_own on silver.requirements using (silver.my_role() is not null and assignee_id = auth.uid());
alter policy notes_own_read on silver.service_notes using (silver.my_role() is not null and staff_id = auth.uid());
alter policy notes_own_in on silver.service_notes with check (silver.my_role() is not null and staff_id = auth.uid() and exists (
  select 1 from silver.time_entries t where t.id = service_notes.time_entry_id and t.staff_id = auth.uid()));
alter policy te_own_read on silver.time_entries using (silver.my_role() is not null and staff_id = auth.uid());
alter policy te_own_in on silver.time_entries with check (silver.my_role() is not null and staff_id = auth.uid() and (
  (shift_id is not null and exists (select 1 from silver.shifts s where s.id = time_entries.shift_id and s.staff_id = auth.uid() and s.client_id = time_entries.client_id and now() >= s.starts_at - interval '15 minutes' and now() <= s.ends_at))
  or (shift_id is null and length(trim(coalesce(unscheduled_reason, ''))) >= 3 and exists (select 1 from silver.shifts s where s.client_id = time_entries.client_id and s.staff_id = auth.uid() and s.ends_at > now() - interval '14 days'))));
alter policy tlogs_own_read on silver.tlogs using (silver.my_role() is not null and entered_by = auth.uid());
alter policy tlogs_own_in on silver.tlogs with check (silver.my_role() is not null and entered_by = auth.uid() and exists (
  select 1 from silver.shifts s where s.client_id = tlogs.client_id and s.staff_id = auth.uid() and s.ends_at > now() - interval '14 days'));
alter policy msg_read on silver.messages using (silver.is_manager() or (silver.my_role() is not null and staff_id = auth.uid()));
