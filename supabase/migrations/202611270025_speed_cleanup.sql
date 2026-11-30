-- Index every foreign key column that has no index starting with it; evaluate auth.uid()/jwt()/role() once per query in policies.
do $$
declare r record; q text; u text; w text;
begin
  for r in
    select c.conrelid::regclass as tbl, c.conname, a.attname as col
    from pg_constraint c
    join pg_class t on t.oid = c.conrelid
    join pg_namespace n on n.oid = t.relnamespace and n.nspname = 'silver'
    join pg_attribute a on a.attrelid = c.conrelid and a.attnum = c.conkey[1]
    where c.contype = 'f'
      and not exists (select 1 from pg_index i where i.indrelid = c.conrelid and i.indkey[0] = c.conkey[1])
  loop
    execute format('create index if not exists %I on %s (%I)', left('ix_' || r.conname, 63), r.tbl, r.col);
  end loop;
  for r in
    select schemaname, tablename, policyname, qual, with_check from pg_policies
    where schemaname = 'silver' and (coalesce(qual,'') ~ 'auth\.(uid|jwt|role)\(\)' or coalesce(with_check,'') ~ 'auth\.(uid|jwt|role)\(\)')
  loop
    u := regexp_replace(coalesce(r.qual,''), '\(\s*select\s+auth\.(uid|jwt|role)\(\)\s+as\s+\w+\s*\)|\(\s*select\s+auth\.(uid|jwt|role)\(\)\s*\)', '@@\1\2@@', 'gi');
    u := regexp_replace(u, 'auth\.(uid|jwt|role)\(\)', '(select auth.\1())', 'gi');
    u := regexp_replace(u, '@@(\w+)@@', '(select auth.\1())', 'g');
    w := regexp_replace(coalesce(r.with_check,''), '\(\s*select\s+auth\.(uid|jwt|role)\(\)\s+as\s+\w+\s*\)|\(\s*select\s+auth\.(uid|jwt|role)\(\)\s*\)', '@@\1\2@@', 'gi');
    w := regexp_replace(w, 'auth\.(uid|jwt|role)\(\)', '(select auth.\1())', 'gi');
    w := regexp_replace(w, '@@(\w+)@@', '(select auth.\1())', 'g');
    q := format('alter policy %I on %I.%I', r.policyname, r.schemaname, r.tablename);
    if r.qual is not null then q := q || ' using (' || u || ')'; end if;
    if r.with_check is not null then q := q || ' with check (' || w || ')'; end if;
    execute q;
  end loop;
end $$;
revoke execute on function silver.guard_owner_role() from public, anon, authenticated;
