-- E-signatures: envelopes (one uploaded PDF), signers (each with a one-time link), fields placed on pages, and an
-- append-only event trail (view / sign / change, with time and IP). Signed-in managers read their own agency's rows;
-- every write goes through the server (service role, scoped to one agency in lib/esign.ts) or esign_submit().
-- Undo (only before real use): drop function silver.esign_submit(uuid,text,jsonb,text,text,text);
--   drop table silver.esign_events, silver.esign_fields, silver.esign_signers, silver.esign_envelopes; delete from storage.buckets where id = 'esign';

-- 0. Audit rows belong to the changed row's own agency. Before this, server-side writes (no signed-in user) fell back to
--    default_org() = ICC, so other agencies' changes landed in ICC's audit log.
create or replace function silver.audit() returns trigger language plpgsql security definer set search_path = silver, public as $$
begin
  insert into audit_log (action, table_name, row_id, before, after, org_id)
  values (lower(tg_op), tg_table_name,
          coalesce((to_jsonb(new)->>'id'), (to_jsonb(old)->>'id')),
          case when tg_op <> 'INSERT' then to_jsonb(old) end,
          case when tg_op <> 'DELETE' then to_jsonb(new) end,
          coalesce((to_jsonb(new)->>'org_id')::uuid, (to_jsonb(old)->>'org_id')::uuid, silver.default_org()));
  return coalesce(new, old);
end $$;
revoke execute on function silver.audit() from public, anon, authenticated;

-- 1. Tables ------------------------------------------------------------------------------------------------------
create table silver.esign_envelopes (
  id uuid primary key default gen_random_uuid(),
  org_id uuid not null default silver.default_org() references silver.orgs(id),
  title text not null check (length(title) between 1 and 200),
  message text check (length(message) <= 2000),
  status text not null default 'draft' check (status in ('draft','sent','finalizing','completed','voided')),
  created_by uuid not null references silver.staff(id),
  original_path text not null,
  original_sha256 text not null,
  pages jsonb not null,                 -- [{w,h,rot}] per page, read from the PDF at upload
  final_path text,
  final_sha256 text,
  expires_at timestamptz,
  sent_at timestamptz, completed_at timestamptz, voided_at timestamptz, void_reason text check (length(void_reason) <= 500),
  created_at timestamptz not null default now()
);
create table silver.esign_signers (
  id uuid primary key default gen_random_uuid(),
  org_id uuid not null default silver.default_org() references silver.orgs(id),
  envelope_id uuid not null references silver.esign_envelopes(id),
  name text not null check (length(name) between 1 and 120),
  email text not null check (length(email) between 3 and 254),
  position int not null,
  status text not null default 'pending' check (status in ('pending','viewed','signed')),
  token_hash text unique,               -- sha256 of the link token; the token itself is never stored
  token_revoked_at timestamptz,
  copy_hash text unique, copy_expires_at timestamptz, -- separate link to download the finished copy
  viewed_at timestamptz, signed_at timestamptz, sign_ip text, sign_ua text,
  created_at timestamptz not null default now()
);
create table silver.esign_fields (
  id uuid primary key default gen_random_uuid(),
  org_id uuid not null default silver.default_org() references silver.orgs(id),
  envelope_id uuid not null references silver.esign_envelopes(id),
  signer_id uuid not null references silver.esign_signers(id),
  kind text not null check (kind in ('signature','initials','date','name','text')),
  page int not null check (page >= 1),
  x real not null check (x >= 0 and x <= 1), y real not null check (y >= 0 and y <= 1),
  w real not null check (w > 0 and x + w <= 1.0001), h real not null check (h > 0 and y + h <= 1.0001),
  required boolean not null default true,
  value text check (length(value) <= 200),
  image_path text,
  filled_at timestamptz
);
create table silver.esign_events (
  id bigserial primary key,
  org_id uuid not null default silver.default_org() references silver.orgs(id),
  envelope_id uuid not null references silver.esign_envelopes(id),
  signer_id uuid references silver.esign_signers(id),
  event text not null check (event in ('created','signer_added','signer_removed','fields_saved','sent','viewed','consented','signed',
    'revoked','resent','reminded','voided','completed','downloaded','copy_sent','link_refused')),
  at timestamptz not null default now(),
  ip text, user_agent text check (length(user_agent) <= 300),
  actor uuid,                            -- staff member, when a person in the app did it
  detail jsonb
);
create index on silver.esign_envelopes (org_id, created_at desc);
create index on silver.esign_signers (envelope_id);
create index on silver.esign_fields (envelope_id);
create index on silver.esign_events (envelope_id, at);

-- 2. Agency wall, read access, triggers -------------------------------------------------------------------------
do $$ declare t text; begin
  foreach t in array array['esign_envelopes','esign_signers','esign_fields','esign_events'] loop
    execute format('alter table silver.%I enable row level security', t);
    execute format('create policy org_wall on silver.%I as restrictive for all to authenticated using (org_id = silver.my_org()) with check (org_id = silver.my_org())', t);
    execute format('create policy esign_mgr_read on silver.%I for select to authenticated using (silver.is_manager())', t);
    execute format('revoke all on silver.%I from anon', t);
    execute format('revoke insert, update, delete on silver.%I from authenticated', t);
    execute format('grant select on silver.%I to authenticated', t);
    execute format('grant all on silver.%I to service_role', t);
    execute format('create trigger fk_same_org before insert or update on silver.%I for each row execute function silver.fk_same_org()', t);
    execute format('create trigger audit_%1$s after insert or update or delete on silver.%1$I for each row execute function silver.audit()', t);
  end loop;
end $$;
grant usage on sequence silver.esign_events_id_seq to service_role;

-- 3. Locks: the original never changes, the record is never deleted, the trail is append-only, a sent document is frozen.
create function silver.esign_envelope_lock() returns trigger language plpgsql set search_path = silver, public as $$
begin
  if tg_op = 'DELETE' then raise exception 'esign: envelopes are kept for the record' using errcode = '42501'; end if;
  if (new.original_path, new.original_sha256, new.pages, new.org_id, new.created_by) is distinct from (old.original_path, old.original_sha256, old.pages, old.org_id, old.created_by)
    then raise exception 'esign: the original document cannot change' using errcode = '42501'; end if;
  if old.final_path is not null and (new.final_path, new.final_sha256) is distinct from (old.final_path, old.final_sha256)
    then raise exception 'esign: the final document cannot change' using errcode = '42501'; end if;
  if old.status in ('completed','voided') and new.status is distinct from old.status
    then raise exception 'esign: a % envelope is final', old.status using errcode = '42501'; end if;
  return new;
end $$;
create trigger esign_envelope_lock before update or delete on silver.esign_envelopes for each row execute function silver.esign_envelope_lock();

create function silver.esign_events_lock() returns trigger language plpgsql set search_path = silver, public as $$
begin raise exception 'esign: the audit trail is append-only' using errcode = '42501'; end $$;
create trigger esign_events_lock before update or delete on silver.esign_events for each row execute function silver.esign_events_lock();

-- Signers: added, removed or renamed only in a draft. Link fields (token, revoke, copy) and progress change any time.
create function silver.esign_signers_lock() returns trigger language plpgsql set search_path = silver, public as $$
declare st text;
begin
  select status into st from silver.esign_envelopes where id = coalesce(new.envelope_id, old.envelope_id);
  if st = 'draft' then return coalesce(new, old); end if;
  if tg_op = 'UPDATE' and (new.envelope_id, new.org_id, new.name, new.email, new.position) is not distinct from (old.envelope_id, old.org_id, old.name, old.email, old.position)
     and not (old.status = 'signed' and new.status is distinct from old.status) then return new; end if;
  raise exception 'esign: signers are locked once the document is sent' using errcode = '42501';
end $$;
create trigger esign_signers_lock before insert or update or delete on silver.esign_signers for each row execute function silver.esign_signers_lock();

-- Fields: free in a draft; once sent, only an empty field may be filled (by esign_submit), and nothing else changes.
create function silver.esign_fields_lock() returns trigger language plpgsql set search_path = silver, public as $$
declare st text;
begin
  select status into st from silver.esign_envelopes where id = coalesce(new.envelope_id, old.envelope_id);
  if st = 'draft' then return coalesce(new, old); end if;
  if tg_op = 'UPDATE' and st = 'sent' and old.filled_at is null
     and (new.envelope_id, new.org_id, new.signer_id, new.kind, new.page, new.x, new.y, new.w, new.h, new.required)
         is not distinct from (old.envelope_id, old.org_id, old.signer_id, old.kind, old.page, old.x, old.y, old.w, old.h, old.required)
    then return new; end if;
  raise exception 'esign: fields are locked once the document is sent' using errcode = '42501';
end $$;
create trigger esign_fields_lock before insert or update or delete on silver.esign_fields for each row execute function silver.esign_fields_lock();

-- 4. Signing, in one transaction. Locks the signer row (a double submit waits, then sees "already signed") and the
--    envelope row (two last signers cannot both miss the "all signed" moment). Returns how many signers are left.
create function silver.esign_submit(p_signer uuid, p_hash text, p_values jsonb, p_ip text, p_ua text, p_consent text)
returns int language plpgsql security definer set search_path = silver, public as $$
declare s silver.esign_signers; e silver.esign_envelopes; f silver.esign_fields; v jsonb; n int;
begin
  select * into s from silver.esign_signers where id = p_signer and token_hash = p_hash for update;
  if not found then raise exception 'esign: link not valid' using errcode = 'P0001'; end if;
  select * into e from silver.esign_envelopes where id = s.envelope_id for update;
  if e.status <> 'sent' then raise exception 'esign: document is %', e.status using errcode = 'P0001'; end if;
  if e.expires_at is not null and e.expires_at <= now() then raise exception 'esign: link expired' using errcode = 'P0001'; end if;
  if s.token_revoked_at is not null then raise exception 'esign: link revoked' using errcode = 'P0001'; end if;
  if s.status = 'signed' then raise exception 'esign: already signed' using errcode = 'P0001'; end if;
  for f in select * from silver.esign_fields where signer_id = s.id loop
    v := p_values -> f.id::text;
    if f.kind in ('signature','initials') then
      if coalesce(v->>'image', '') not like (e.org_id::text || '/' || e.id::text || '/sig/%') then
        if f.required then raise exception 'esign: field % missing', f.id using errcode = 'P0001'; end if;
        continue;
      end if;
      update silver.esign_fields set image_path = v->>'image', filled_at = now() where id = f.id;
    elsif f.kind = 'date' then
      update silver.esign_fields set value = to_char(now() at time zone 'America/Chicago', 'MM/DD/YYYY'), filled_at = now() where id = f.id;
    else
      if coalesce(btrim(v->>'text'), '') = '' then
        if f.required then raise exception 'esign: field % missing', f.id using errcode = 'P0001'; end if;
        continue;
      end if;
      update silver.esign_fields set value = left(btrim(v->>'text'), 200), filled_at = now() where id = f.id;
    end if;
  end loop;
  update silver.esign_signers set status = 'signed', signed_at = now(), sign_ip = left(p_ip, 64), sign_ua = left(p_ua, 300) where id = s.id;
  insert into silver.esign_events (org_id, envelope_id, signer_id, event, ip, user_agent, detail)
    values (e.org_id, e.id, s.id, 'signed', left(p_ip, 64), left(p_ua, 300), jsonb_build_object('consent', left(p_consent, 500)));
  select count(*) into n from silver.esign_signers where envelope_id = e.id and status <> 'signed';
  if n = 0 then update silver.esign_envelopes set status = 'finalizing' where id = e.id; end if;
  return n;
end $$;
revoke all on function silver.esign_submit(uuid, text, jsonb, text, text, text) from public, anon, authenticated;
grant execute on function silver.esign_submit(uuid, text, jsonb, text, text, text) to service_role;
revoke execute on function silver.esign_envelope_lock(), silver.esign_events_lock(), silver.esign_signers_lock(), silver.esign_fields_lock() from public, anon, authenticated;

-- 5. Files: private bucket, server access only (no storage policy, so signed-in users and visitors cannot reach it).
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('esign', 'esign', false, 26214400, array['application/pdf', 'image/png'])
on conflict (id) do nothing;

-- 6. /sign and /esign are app pages, so no agency may take them as its address.
create or replace function silver.make_slug(nm text) returns text language plpgsql set search_path = silver, pg_temp as $$
declare base text := left(trim(both '-' from regexp_replace(lower(coalesce(nm,'')), '[^a-z0-9]+', '-', 'g')), 40); s text; i int := 1;
begin
  if base = '' then base := 'agency'; end if;
  s := base;
  while s in ('agent','ai','announcements','api','audit','auth','authorizations','billing','binders','clients','clock','contractor-preview','coverage','credentials','demo','documents','employees','family-updates','field','icon','login','manifest','messages','no-access','notes','notifications','oversight','people','platform','profile','recruiting','reports','schedule','settings','start','team','tlogs','visits','welcome','workspace','admin','app','www','icc','sign','esign','my-time','open-shifts','setup')
        or exists (select 1 from silver.orgs where slug = s) loop
    i := i + 1; s := base || '-' || i;
  end loop;
  return s;
end $$;
revoke execute on function silver.make_slug(text) from public, anon, authenticated;
