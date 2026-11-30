-- Clock-in: scheduled shifts open 15 min before start; unscheduled clock-ins need a reason (ported from ZovaVera).
set search_path = silver, public, extensions;
alter table time_entries add column unscheduled_reason text check (length(unscheduled_reason) <= 500);
drop policy te_own_in on time_entries;
create policy te_own_in on time_entries for insert with check (
  staff_id = auth.uid() and (
    (shift_id is not null and exists (select 1 from shifts s where s.id = shift_id and s.staff_id = auth.uid()
       and s.client_id = time_entries.client_id and now() between s.starts_at - interval '15 minutes' and s.ends_at))
    or (shift_id is null and length(trim(coalesce(unscheduled_reason, ''))) >= 3
       and exists (select 1 from shifts s where s.client_id = time_entries.client_id and s.staff_id = auth.uid()))
  ));
