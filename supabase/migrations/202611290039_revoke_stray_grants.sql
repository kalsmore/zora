-- Trigger helpers need no caller EXECUTE; closing it removes them from the public API (advisor finding).
-- platform_admins: repo already revokes it (0010b); production had drifted, so repeat it (idempotent).
-- Undo: grant execute on function silver.time_entry_edit() to public; grant select on silver.platform_admins to authenticated;
revoke execute on function silver.time_entry_edit() from public, anon, authenticated;
revoke all on silver.platform_admins from public, anon, authenticated;
