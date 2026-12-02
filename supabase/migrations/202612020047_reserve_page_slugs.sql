-- /brand and /ui are public asset folders, so no agency may take them as its address.
-- Same function as 202611300042_esign.sql, two more names.
create or replace function silver.make_slug(nm text) returns text language plpgsql set search_path = silver, pg_temp as $$
declare base text := left(trim(both '-' from regexp_replace(lower(coalesce(nm,'')), '[^a-z0-9]+', '-', 'g')), 40); s text; i int := 1;
begin
  if base = '' then base := 'agency'; end if;
  s := base;
  while s in ('agent','ai','announcements','api','audit','auth','authorizations','billing','binders','clients','clock','contractor-preview','coverage','credentials','demo','documents','employees','family-updates','field','icon','login','manifest','messages','no-access','notes','notifications','oversight','people','platform','profile','recruiting','reports','schedule','settings','start','team','tlogs','visits','welcome','workspace','admin','app','www','icc','sign','esign','my-time','open-shifts','setup','brand','ui')
        or exists (select 1 from silver.orgs where slug = s) loop
    i := i + 1; s := base || '-' || i;
  end loop;
  return s;
end $$;
revoke execute on function silver.make_slug(text) from public, anon, authenticated;
