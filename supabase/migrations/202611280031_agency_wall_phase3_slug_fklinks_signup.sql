-- Mirrors production 20261128204505 agency_wall_phase3_slug_fklinks_signup.
alter table silver.orgs add column if not exists slug text;
create or replace function silver.make_slug(nm text) returns text language plpgsql as $$
declare base text := left(trim(both '-' from regexp_replace(lower(coalesce(nm,'')), '[^a-z0-9]+', '-', 'g')), 40); s text; i int := 1;
begin
  if base = '' then base := 'agency'; end if;
  s := base;
  while s in ('agent','ai','announcements','api','audit','auth','authorizations','billing','binders','clients','clock','contractor-preview','coverage','credentials','demo','documents','employees','family-updates','field','icon','login','manifest','messages','no-access','notes','notifications','oversight','people','platform','profile','recruiting','reports','schedule','settings','start','team','tlogs','visits','welcome','workspace','admin','app','www','icc')
        or exists (select 1 from silver.orgs where slug = s) loop
    i := i + 1; s := base || '-' || i;
  end loop;
  return s;
end $$;
update silver.orgs set slug = 'icc' where id = '11111111-1111-4111-8111-111111111111' and slug is null;
update silver.orgs o set slug = silver.make_slug(o.name) where slug is null;
alter table silver.orgs alter column slug set not null;
create unique index if not exists orgs_slug_key on silver.orgs (slug);

create or replace function silver.create_agency(uid uuid, nm text, em text) returns text language plpgsql security definer set search_path to 'silver','public' as $$
declare oid uuid := gen_random_uuid(); s text;
begin
  s := silver.make_slug(nm);
  insert into orgs (id, name, owner_id, slug) values (oid, nm, uid, s);
  insert into org_members (org_id, user_id, role) values (oid, uid, 'owner');
  insert into settings (org_id, key, value) values (oid, 'agency', nm);
  insert into staff (id, full_name, email, role, org_id) values (uid, nm || ' owner', em, 'owner', oid);
  return s;
end $$;
revoke all on function silver.create_agency(uuid, text, text) from public, anon, authenticated;

create or replace function silver.fk_same_org() returns trigger language plpgsql security definer set search_path to 'silver','public' as $$
declare r record; v text; bad boolean;
begin
  for r in select a.attname col, pa.attname pcol, c.confrelid::regclass::text parent, format_type(pa.atttypid, pa.atttypmod) typ
    from pg_constraint c join pg_attribute a on a.attrelid = c.conrelid and a.attnum = c.conkey[1] join pg_attribute pa on pa.attrelid = c.confrelid and pa.attnum = c.confkey[1]
    where c.contype = 'f' and c.conrelid = tg_relid and array_length(c.conkey, 1) = 1
      and exists (select 1 from pg_attribute x where x.attrelid = c.confrelid and x.attname = 'org_id' and not x.attisdropped)
  loop
    execute format('select ($1).%I::text', r.col) into v using new;
    if v is not null then
      execute format('select exists (select 1 from %s where %I = $1::%s and org_id <> $2)', r.parent, r.pcol, r.typ) into bad using v, new.org_id;
      if bad then raise exception 'cross-agency link blocked (%.%)', tg_table_name, r.col using errcode = '23514'; end if;
    end if;
  end loop;
  return new;
end $$;
do $$ declare t text; begin
  for t in select distinct c.conrelid::regclass::text from pg_constraint c
    where c.contype = 'f' and array_length(c.conkey, 1) = 1 and c.connamespace = 'silver'::regnamespace
      and exists (select 1 from pg_attribute x where x.attrelid = c.confrelid and x.attname = 'org_id' and not x.attisdropped)
      and exists (select 1 from pg_attribute x where x.attrelid = c.conrelid and x.attname = 'org_id' and not x.attisdropped)
  loop
    execute format('drop trigger if exists fk_same_org on %s', t);
    execute format('create trigger fk_same_org before insert or update on %s for each row execute function silver.fk_same_org()', t);
  end loop;
end $$;

update auth.users set raw_app_meta_data = coalesce(raw_app_meta_data,'{}'::jsonb) || '{"self_signup":"true"}'::jsonb where raw_user_meta_data->>'self_signup' = 'true';
create or replace function silver.claim_invite() returns void language sql security definer set search_path to 'silver','public' as $$
  insert into staff (id, full_name, email, role, org_id)
  select u.id, i.full_name, u.email, i.role, i.org_id from auth.users u join invites i on lower(i.email) = lower(u.email)
  where u.id = auth.uid() and u.email_confirmed_at is not null and coalesce(u.raw_app_meta_data->>'self_signup','') <> 'true'
  on conflict (id) do nothing
$$;
create or replace function silver.handle_new_user() returns trigger language plpgsql security definer set search_path to 'silver','public' as $$
begin
  insert into staff (id, full_name, email, role, org_id)
  select new.id, i.full_name, new.email, i.role, i.org_id from invites i
  where lower(i.email) = lower(new.email) and new.email_confirmed_at is not null
    and coalesce(new.raw_app_meta_data->>'self_signup','') <> 'true'
  on conflict (id) do nothing;
  return new;
exception when others then
  return new;
end $$;

create or replace function silver.owner_guard() returns trigger language plpgsql security definer set search_path to 'silver','public' as $$
begin
  if old.role = 'owner' and auth.uid() is not null and silver.my_role() <> 'owner' and (new.active is distinct from old.active or new.role is distinct from old.role) then
    raise exception 'Only an owner can change an owner' using errcode = '42501';
  end if;
  return new;
end $$;
drop trigger if exists owner_guard on silver.staff;
create trigger owner_guard before update on silver.staff for each row execute function silver.owner_guard();
