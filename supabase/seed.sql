set search_path = silver, public;
-- Replace titles with ICC's 18 revised binders. Requirements are starters; add the rest in the app.

insert into invites (email, full_name, role) values
  ('ayubmahad7@gmail.com', 'Ayub Huruse', 'owner');  -- test owner; add your Microsoft login in Settings

insert into binders (number, title) values
 (1,'Governance, Licensing & Administration'),
 (2,'Client Rights & Home Care Bill of Rights'),
 (3,'Admission, Service Agreements & Discharge'),
 (4,'Assessment, Service Planning & Reviews'),
 (5,'Medication Management'),
 (6,'Treatment & Therapy Management'),
 (7,'Infection Prevention & Control'),
 (8,'Emergency Preparedness'),
 (9,'Background Studies & Contractor Qualifications'),
 (10,'Contractor Training & Competency'),
 (11,'RN Supervision & Oversight'),
 (12,'Quality Assurance & Performance Improvement'),
 (13,'HIPAA Privacy'),
 (14,'HIPAA Security'),
 (15,'Vulnerable Adults & Maltreatment Reporting'),
 (16,'Complaints & Grievances'),
 (17,'Clinical Records & Documentation'),
 (18,'EVV, Billing & Program Integrity');

insert into requirements (binder_id, title, kind, frequency_months) values
 (1,'Current license posted / on file','document',12),
 (1,'Policies reviewed and approved by owner','review',12),
 (2,'Bill of Rights given to each client (signed)','signature',null),
 (4,'Service plan reviews current','review',null),
 (5,'Medication management policy','policy',12),
 (7,'Infection control program & annual review','review',12),
 (7,'TB screening program','policy',12),
 (8,'Emergency preparedness plan','policy',12),
 (8,'Emergency drill / tabletop exercise','document',12),
 (9,'DHS background study for every contractor','document',null),
 (10,'Orientation training before first visit','training',null),
 (10,'Annual training (8 hours)','training',12),
 (11,'RN supervision visits on schedule','review',null),
 (12,'QAPI plan','policy',12),
 (12,'Quarterly QA meeting minutes','document',3),
 (13,'Notice of Privacy Practices','policy',12),
 (13,'HIPAA privacy training','training',12),
 (14,'HIPAA security risk assessment','review',12),
 (14,'Signed BAAs on file (Microsoft, Supabase, Vercel, AI, Twilio)','document',12),
 (15,'Vulnerable adult reporting policy & training','training',12),
 (16,'Complaint log reviewed','review',3),
 (17,'Record retention policy','policy',12),
 (18,'EVV compliance review','review',3);

insert into clients (full_name, service_type, start_date, next_review_on, care_plan) values
 ('Test Client One','PCA', current_date - 30, current_date + 10, 'TEST DATA: bathing assist 3x/week, meal prep daily'),
 ('Test Client Two','Skilled nursing', current_date - 5, current_date + 60, null);

insert into app_links (name, url, icon, sort) values
 ('Outlook','https://outlook.office.com/mail/','📧',1),
 ('Calendar','https://outlook.office.com/calendar/','📅',2),
 ('EVV','https://www.hhaexchange.com/','📍',3),
 ('Billing','https://mn-its.dhs.state.mn.us/','💵',4),
 ('Documents','https://www.office.com/launch/sharepoint','📁',5),
 ('Records','/people','🗂️',6);
