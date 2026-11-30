-- Safety: refuses to run unless this session said `set app.environment = 'demo';` first. Never run against production.
do $$ begin
  if coalesce(current_setting('app.environment', true), '') <> 'demo' then raise exception 'demo SQL is for a demo database only: set app.environment = ''demo'' first'; end if;
end $$;
-- Demo data for presentations. All people and events are fictional. Remove with demo_clear.sql.
set search_path = silver, public;

insert into staff (id, full_name, email, role, phone, hire_date) values
 ('de000000-0000-0000-0000-000000000001','Amina Hassan','amina.demo@silververt.test','contractor','612-555-0101', current_date - 400),
 ('de000000-0000-0000-0000-000000000002','Marcus Johnson','marcus.demo@silververt.test','contractor','612-555-0102', current_date - 300),
 ('de000000-0000-0000-0000-000000000003','Hodan Ali','hodan.demo@silververt.test','contractor','612-555-0103', current_date - 120),
 ('de000000-0000-0000-0000-000000000004','Lisa Nguyen','lisa.demo@silververt.test','contractor','612-555-0104', current_date - 45),
 ('de000000-0000-0000-0000-000000000005','Rita Olson, RN','rita.demo@silververt.test','rn','612-555-0105', current_date - 500),
 ('de000000-0000-0000-0000-000000000006','Fatima Yusuf','fatima.demo@silververt.test','office','612-555-0106', current_date - 200);

delete from clients where full_name like 'Test Client%';
insert into clients (id, full_name, dob, phone, address, service_type, start_date, next_review_on, care_plan, care_plan_approved_by, care_plan_approved_at) values
 ('de000000-0000-0000-0000-0000000000c1','Margaret Ellis','1941-03-12','952-555-0141','Bloomington, MN','PCA', current_date - 210, current_date + 40, 'Bathing assist 3x/week, meal prep daily, medication reminders AM/PM, fall precautions.', 'de000000-0000-0000-0000-000000000005', now() - interval '30 days'),
 ('de000000-0000-0000-0000-0000000000c2','Robert Chen','1948-07-02','952-555-0142','Edina, MN','Skilled nursing', current_date - 25, current_date + 12, 'RN wound check 2x/week, medication setup weekly, vitals each visit.', 'de000000-0000-0000-0000-000000000005', now() - interval '20 days'),
 ('de000000-0000-0000-0000-0000000000c3','Dolores Martinez','1939-11-23','952-555-0143','Richfield, MN','PCA', current_date - 400, current_date - 6, 'Dressing and grooming daily, light housekeeping, escort to appointments.', 'de000000-0000-0000-0000-000000000005', now() - interval '200 days'),
 ('de000000-0000-0000-0000-0000000000c4','James Whitaker','1952-01-30','952-555-0144','Bloomington, MN','Homemaking', current_date - 60, current_date + 120, 'Housekeeping 2x/week, grocery shopping, laundry.', 'de000000-0000-0000-0000-000000000005', now() - interval '55 days'),
 ('de000000-0000-0000-0000-0000000000c5','Helen Anderson','1944-05-17','952-555-0145','Eden Prairie, MN','CFSS', current_date - 150, current_date + 75, 'Mobility support, meal prep, community outings weekly.', 'de000000-0000-0000-0000-000000000005', now() - interval '90 days'),
 ('de000000-0000-0000-0000-0000000000c6','Samuel Okafor','1950-09-08','952-555-0146','Minneapolis, MN','PCA', current_date - 5, current_date + 85, 'Bathing assist daily, meal prep, medication reminders. (Updated after intake — waiting for RN approval.)', null, null);

-- Shifts: recent, today, tomorrow and this week
insert into shifts (id, client_id, staff_id, starts_at, ends_at) values
 ('de000000-0000-0000-0000-0000000005a1','de000000-0000-0000-0000-0000000000c1','de000000-0000-0000-0000-000000000001', now() - interval '33 hours', now() - interval '30 hours'),
 ('de000000-0000-0000-0000-0000000005a2','de000000-0000-0000-0000-0000000000c2','de000000-0000-0000-0000-000000000002', now() - interval '28 hours', now() - interval '25 hours'),
 ('de000000-0000-0000-0000-0000000005a3','de000000-0000-0000-0000-0000000000c3','de000000-0000-0000-0000-000000000003', now() - interval '9 hours', now() - interval '6 hours'),
 ('de000000-0000-0000-0000-0000000005a4','de000000-0000-0000-0000-0000000000c4','de000000-0000-0000-0000-000000000004', now() - interval '20 hours', now() - interval '17 hours'),
 ('de000000-0000-0000-0000-0000000005a5','de000000-0000-0000-0000-0000000000c5','de000000-0000-0000-0000-000000000001', now() - interval '5 hours', now() - interval '3 hours'),
 ('de000000-0000-0000-0000-0000000005b1','de000000-0000-0000-0000-0000000000c1','de000000-0000-0000-0000-000000000001', (date_trunc('day', now() at time zone 'America/Chicago') at time zone 'America/Chicago') + interval '1 day 8 hours', (date_trunc('day', now() at time zone 'America/Chicago') at time zone 'America/Chicago') + interval '1 day 11 hours'),
 ('de000000-0000-0000-0000-0000000005b2','de000000-0000-0000-0000-0000000000c2','de000000-0000-0000-0000-000000000005', (date_trunc('day', now() at time zone 'America/Chicago') at time zone 'America/Chicago') + interval '1 day 9 hours', (date_trunc('day', now() at time zone 'America/Chicago') at time zone 'America/Chicago') + interval '1 day 10 hours'),
 ('de000000-0000-0000-0000-0000000005b3','de000000-0000-0000-0000-0000000000c3','de000000-0000-0000-0000-000000000003', (date_trunc('day', now() at time zone 'America/Chicago') at time zone 'America/Chicago') + interval '1 day 10 hours', (date_trunc('day', now() at time zone 'America/Chicago') at time zone 'America/Chicago') + interval '1 day 13 hours'),
 ('de000000-0000-0000-0000-0000000005b4','de000000-0000-0000-0000-0000000000c6','de000000-0000-0000-0000-000000000002', (date_trunc('day', now() at time zone 'America/Chicago') at time zone 'America/Chicago') + interval '1 day 12 hours', (date_trunc('day', now() at time zone 'America/Chicago') at time zone 'America/Chicago') + interval '1 day 14 hours'),
 ('de000000-0000-0000-0000-0000000005b5','de000000-0000-0000-0000-0000000000c5','de000000-0000-0000-0000-000000000004', (date_trunc('day', now() at time zone 'America/Chicago') at time zone 'America/Chicago') + interval '2 days 9 hours', (date_trunc('day', now() at time zone 'America/Chicago') at time zone 'America/Chicago') + interval '2 days 11 hours'),
 ('de000000-0000-0000-0000-0000000005b6','de000000-0000-0000-0000-0000000000c4','de000000-0000-0000-0000-000000000004', (date_trunc('day', now() at time zone 'America/Chicago') at time zone 'America/Chicago') + interval '3 days 8 hours', (date_trunc('day', now() at time zone 'America/Chicago') at time zone 'America/Chicago') + interval '3 days 10 hours'),
 ('de000000-0000-0000-0000-0000000005b7','de000000-0000-0000-0000-0000000000c1','de000000-0000-0000-0000-000000000001', (date_trunc('day', now() at time zone 'America/Chicago') at time zone 'America/Chicago') + interval '3 days 8 hours', (date_trunc('day', now() at time zone 'America/Chicago') at time zone 'America/Chicago') + interval '3 days 11 hours');

-- Clock-ins (Bloomington-area coordinates). Lisa never clocked out -> red.
insert into time_entries (id, shift_id, staff_id, client_id, clock_in, clock_out, in_lat, in_lng, out_lat, out_lng) values
 ('de000000-0000-0000-0000-0000000007e1','de000000-0000-0000-0000-0000000005a1','de000000-0000-0000-0000-000000000001','de000000-0000-0000-0000-0000000000c1', now() - interval '33 hours 4 minutes', now() - interval '30 hours 2 minutes', 44.8408, -93.2983, 44.8408, -93.2983),
 ('de000000-0000-0000-0000-0000000007e2','de000000-0000-0000-0000-0000000005a2','de000000-0000-0000-0000-000000000002','de000000-0000-0000-0000-0000000000c2', now() - interval '28 hours', now() - interval '25 hours 5 minutes', 44.8897, -93.3499, 44.8897, -93.3499),
 ('de000000-0000-0000-0000-0000000007e3','de000000-0000-0000-0000-0000000005a3','de000000-0000-0000-0000-000000000003','de000000-0000-0000-0000-0000000000c3', now() - interval '9 hours 7 minutes', now() - interval '6 hours', 44.8833, -93.2830, 44.8833, -93.2830),
 ('de000000-0000-0000-0000-0000000007e4','de000000-0000-0000-0000-0000000005a4','de000000-0000-0000-0000-000000000004','de000000-0000-0000-0000-0000000000c4', now() - interval '20 hours 3 minutes', null, 44.8335, -93.3160, null, null),
 ('de000000-0000-0000-0000-0000000007e5','de000000-0000-0000-0000-0000000005a5','de000000-0000-0000-0000-000000000001','de000000-0000-0000-0000-0000000000c5', now() - interval '5 hours 2 minutes', now() - interval '3 hours 1 minute', 44.8547, -93.4708, 44.8547, -93.4708);

-- Visit notes: one RN-reviewed, two waiting; Hodan's visit has no note -> red.
insert into service_notes (time_entry_id, staff_id, tasks_done, note, client_declined, signed_at, rn_reviewed_by, rn_reviewed_at, rn_comment) values
 ('de000000-0000-0000-0000-0000000007e1','de000000-0000-0000-0000-000000000001','Bathing assist, meal prep (breakfast + lunch), AM medication reminder, light housekeeping','Client in good spirits, ate well. Walker within reach at all times. No concerns.', null, now() - interval '30 hours', 'de000000-0000-0000-0000-000000000005', now() - interval '26 hours', 'Good documentation.'),
 ('de000000-0000-0000-0000-0000000007e2','de000000-0000-0000-0000-000000000002','Vitals, wound dressing check, medication setup for the week','Wound healing well, no redness. BP 132/84. Reminded client about follow-up appointment Monday.', null, now() - interval '25 hours', null, null, null),
 ('de000000-0000-0000-0000-0000000007e5','de000000-0000-0000-0000-000000000001','Mobility support, meal prep, short walk outside','Client walked 10 minutes with standby assist. Asked about community outing schedule.', 'Declined laundry today', now() - interval '3 hours', null, null, null);

-- T-Logs (Therap style)
insert into tlogs (id, client_id, entered_by, entered_at, types, level, summary, description, reporter, reported_on, reviewed_by, reviewed_at, review_comment) values
 ('de000000-0000-0000-0000-0000000001a1','de000000-0000-0000-0000-0000000000c1','de000000-0000-0000-0000-000000000001', now() - interval '3 hours', array['Health','Follow-up'], 'High', 'Found sitting on bedroom floor, no injury, assisted up', 'On arrival client was sitting on the floor next to the bed. Client said she slid off while getting up. No visible injury, no pain reported. Assisted up with gait belt. Daughter notified by phone. Recommend RN fall-risk follow-up.', null, now() - interval '3 hours', null, null, null),
 ('de000000-0000-0000-0000-0000000001a2','de000000-0000-0000-0000-0000000000c6','de000000-0000-0000-0000-000000000002', now() - interval '26 hours', array['Behavior','Notes'], 'Medium', 'Refused shower for the third day in a row', 'Client declined shower again, said he feels too tired. Offered sponge bath, accepted. Please review care plan approach.', null, null, null, null, null),
 ('de000000-0000-0000-0000-0000000001a3','de000000-0000-0000-0000-0000000000c2','de000000-0000-0000-0000-000000000006', now() - interval '2 days', array['Contacts'], 'Low', 'Daughter called with new phone number', 'Daughter called the office to update her contact number. Updated in client profile.', 'Client''s daughter', now() - interval '2 days', 'de000000-0000-0000-0000-000000000005', now() - interval '40 hours', 'Noted.');

-- RN visits: Dolores overdue, James none on file, Robert due soon
insert into rn_visits (id, client_id, rn_id, visit_on, kind, supervised_staff_id, notes, next_due_on) values
 ('de000000-0000-0000-0000-0000000009b1','de000000-0000-0000-0000-0000000000c1','de000000-0000-0000-0000-000000000005', current_date - 60, 'Supervisory visit', 'de000000-0000-0000-0000-000000000001', 'Care plan followed; caregiver competent with transfers.', current_date + 30),
 ('de000000-0000-0000-0000-0000000009b2','de000000-0000-0000-0000-0000000000c2','de000000-0000-0000-0000-000000000005', current_date - 25, 'Initial assessment', null, 'Wound care plan established.', current_date + 10),
 ('de000000-0000-0000-0000-0000000009b3','de000000-0000-0000-0000-0000000000c3','de000000-0000-0000-0000-000000000005', current_date - 100, 'Supervisory visit', 'de000000-0000-0000-0000-000000000003', 'No concerns at the time.', current_date - 10),
 ('de000000-0000-0000-0000-0000000009b4','de000000-0000-0000-0000-0000000000c5','de000000-0000-0000-0000-000000000005', current_date - 40, 'Reassessment', 'de000000-0000-0000-0000-000000000004', 'Mobility improved since last review.', current_date + 50),
 ('de000000-0000-0000-0000-0000000009b5','de000000-0000-0000-0000-0000000000c6','de000000-0000-0000-0000-000000000005', current_date - 5, 'Initial assessment', null, 'New client intake completed.', current_date + 85);

-- Binders: most items ready, a few yellow, two red
update requirements set label = 'green', completed_on = current_date - 45, completed_by = 'de000000-0000-0000-0000-000000000006',
  due_on = case when frequency_months is not null then current_date - 45 + make_interval(months => frequency_months) end;
update requirements set label = 'red', completed_on = null, due_on = current_date - 14 where title = 'Emergency drill / tabletop exercise';
update requirements set label = 'red', completed_on = null, due_on = null where title like 'Signed BAAs%';
update requirements set label = 'yellow' where title in ('QAPI plan', 'Complaint log reviewed');
update requirements set due_on = current_date + 9 where title = 'Quarterly QA meeting minutes';
update requirements set due_on = current_date + 21 where title = 'EVV compliance review';

-- Contractor training & signatures
insert into requirements (id, binder_id, title, kind, assignee_id, frequency_months, label, completed_on, due_on) values
 ('de000000-0000-0000-0000-00000000a001', (select id from binders where number = 10), 'Annual training (8 hours) — Marcus Johnson', 'training', 'de000000-0000-0000-0000-000000000002', 12, 'green', current_date - 352, current_date + 13),
 ('de000000-0000-0000-0000-00000000a002', (select id from binders where number = 13), 'HIPAA privacy training — Lisa Nguyen', 'training', 'de000000-0000-0000-0000-000000000004', 12, 'red', null, current_date - 3),
 ('de000000-0000-0000-0000-00000000a003', (select id from binders where number = 9), 'DHS background study — Lisa Nguyen', 'document', 'de000000-0000-0000-0000-000000000004', null, 'green', current_date - 50, null),
 ('de000000-0000-0000-0000-00000000a004', (select id from binders where number = 10), 'Orientation training — Hodan Ali', 'training', 'de000000-0000-0000-0000-000000000003', null, 'green', current_date - 125, null),
 ('de000000-0000-0000-0000-00000000a005', (select id from binders where number = 7), 'TB screening — Hodan Ali', 'document', 'de000000-0000-0000-0000-000000000003', 12, 'yellow', current_date - 340, current_date + 25),
 ('de000000-0000-0000-0000-00000000a006', (select id from binders where number = 3), 'Admission & service agreement policy', 'policy', null, 'green', current_date - 45, current_date + 320),
 ('de000000-0000-0000-0000-00000000a007', (select id from binders where number = 6), 'Treatment & therapy management policy', 'policy', null, 'green', current_date - 45, current_date + 320);

-- This morning's executive briefing
insert into briefings (created_at, body) values (now(), $b$Morning, Ayub. Two things can't wait today. Everything else is routine.

1) Today
- 🔴 Margaret Ellis slid off her bed yesterday afternoon. Amina found her on the floor, no injury, and her daughter already knows. I'd have Rita see her this week for a fall-risk check, and her daughter has asked for a call from you.
- 🔴 Lisa never clocked out of her last visit with James Whitaker. A two-minute call to confirm her real end time keeps payroll clean.

2) Also on the list
- 🔴 Hodan hasn't written yesterday's note for Dolores Martinez yet.
- 🔴 Dolores is 10 days past her RN supervisory visit, and her plan review slipped too. Rita could see her on the same trip as Margaret; they're ten minutes apart.
- 🟡 Samuel Okafor's updated care plan is waiting on Rita's approval.

3) Inbox
27 new since yesterday. Two from the state, neither urgent:
- MDH says the license renewal window opens next month. I'll remind you on the 1st.
- DHS sent an EVV reminder for PCA and CFSS providers. It lines up with the EVV review already due in three weeks.
Worth a look:
- Margaret's daughter would like a call about the fall.
- Your broker sent the liability renewal quote. It's due in two weeks.
- Payroll needs timesheets by Monday at 10.
- A CNA with three years' experience wants to interview this week.
The other 21 are newsletters and receipts.

4) Survey readiness
- We're at 70%. Three gaps would show up if MDH walked in today: the emergency drill is 14 days late, the signed BAAs aren't on file, and Lisa's HIPAA training has lapsed.
- Coming up: QA meeting minutes in 9 days, Marcus's annual training in 13, the EVV review in 21.

If you do one thing today: put the tabletop drill on the calendar. It's the gap surveyors find first, and it takes an hour.
[demo]$b$);
