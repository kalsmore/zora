-- The 55 old CareFlow tables in `public` are unused by the app (nothing in `silver` references them). Cut off outside access now; nothing is deleted.
-- Undo: grant all on all tables in schema public to anon, authenticated; grant all on all sequences in schema public to anon, authenticated; grant execute on function public.app_bootstrap(uuid) to authenticated;
revoke all on all tables in schema public from anon, authenticated;
revoke all on all sequences in schema public from anon, authenticated;
do $$ begin -- the old function exists on production only, not on a fresh database
  if to_regprocedure('public.app_bootstrap(uuid)') is not null then revoke execute on function public.app_bootstrap(uuid) from authenticated; end if;
end $$;
