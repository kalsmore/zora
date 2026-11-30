-- Binders: each item is a document you upload, view and label (green = ready).
set search_path = silver, public, extensions;

alter table requirements add column label text check (label in ('green','yellow','red'));
update requirements set label = case when completed_on is not null then 'green' else 'red' end;
alter table requirements alter column label set default 'red', alter column label set not null;

create or replace function sign_requirement(rid uuid) returns void language sql security definer set search_path = silver, public as $$
  update requirements set label = 'green', completed_on = current_date, completed_by = auth.uid(),
    due_on = case when frequency_months is not null then (current_date + make_interval(months => frequency_months))::date else due_on end
  where id = rid and assignee_id = auth.uid() and kind in ('signature','policy')
$$;
