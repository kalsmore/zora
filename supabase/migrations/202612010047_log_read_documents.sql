-- Document downloads were never written to the audit log: the route passed a label log_read does not accept, and
-- log_read drops unknown labels without an error. Accept company_documents (the table name, like the other labels).
-- Same signature and body otherwise, so existing grants (authenticated: execute; anon: none) stay as they are.
create or replace function silver.log_read(t text, rid text) returns void language sql security definer set search_path to 'silver','public' as $$
  insert into audit_log (action, table_name, row_id) select 'read', t, rid
   where silver.my_role() is not null
     and (t in ('clients','staff','tlogs','service_notes','requirements','time_entries','company_documents') or t ~ '^export:[a-z0-9_-]{1,40}$')
$$;
