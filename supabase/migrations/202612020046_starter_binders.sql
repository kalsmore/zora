-- A new agency starts with the standard compliance binders and their agency-wide checklist items,
-- copied from ICC's binders by title only: no files, dates, people or completion state.
create or replace function silver.create_agency(uid uuid, nm text, em text) returns text language plpgsql security definer set search_path to 'silver','public' as $$
declare oid uuid := gen_random_uuid(); s text; icc uuid := '11111111-1111-4111-8111-111111111111';
begin
  s := silver.make_slug(nm);
  insert into orgs (id, name, owner_id, slug) values (oid, nm, uid, s);
  insert into org_members (org_id, user_id, role) values (oid, uid, 'owner');
  insert into settings (org_id, key, value) values (oid, 'agency', nm);
  insert into staff (id, full_name, email, role, org_id) values (uid, nm || ' owner', em, 'owner', oid);
  insert into binders (org_id, number, title) select oid, number, title from binders where org_id = icc;
  insert into requirements (org_id, binder_id, title, kind, frequency_months)
    select oid, nb.id, r.title, r.kind, r.frequency_months
    from requirements r join binders ib on ib.id = r.binder_id and ib.org_id = icc
    join binders nb on nb.org_id = oid and nb.number = ib.number
    where r.org_id = icc and r.assignee_id is null;
  return s;
end $$;
revoke all on function silver.create_agency(uuid, text, text) from public, anon, authenticated;

-- Agencies that signed up before this change and still have no binders get the same starter set.
do $$
declare o uuid; icc uuid := '11111111-1111-4111-8111-111111111111';
begin
  for o in select id from silver.orgs where id <> icc and not exists (select 1 from silver.binders b where b.org_id = orgs.id) loop
    insert into silver.binders (org_id, number, title) select o, number, title from silver.binders where org_id = icc;
    insert into silver.requirements (org_id, binder_id, title, kind, frequency_months)
      select o, nb.id, r.title, r.kind, r.frequency_months
      from silver.requirements r join silver.binders ib on ib.id = r.binder_id and ib.org_id = icc
      join silver.binders nb on nb.org_id = o and nb.number = ib.number
      where r.org_id = icc and r.assignee_id is null;
  end loop;
end $$;
