import test, { before } from 'node:test'
import assert from 'node:assert/strict'
import type { PGlite } from '@electric-sql/pglite'
import { freshDb } from './harness'

// Two agencies on one database. Runs the real migrations on a throwaway Postgres: never touches production.
const A = '0000000a-0000-4000-8000-000000000001', B = '0000000b-0000-4000-8000-000000000001', A2 = '0000000a-0000-4000-8000-000000000002'
const OA = 'aaaaaaaa-0000-4000-8000-000000000001', OB = 'bbbbbbbb-0000-4000-8000-000000000001'
const CA = 'ca000000-0000-4000-8000-000000000001', CB = 'cb000000-0000-4000-8000-000000000001'
let db: PGlite

// Run a query as a signed-in user, then go back to the superuser.
async function as<T = any>(uid: string, sql: string) {
  await db.exec(`select set_config('request.jwt.claim.sub', '${uid}', false); set role authenticated`)
  try { return (await db.query<T>(sql)).rows } finally { await db.exec('reset role') }
}
const count = async (uid: string, table: string) => Number((await as(uid, `select count(*)::int n from silver.${table}`))[0].n)
const fails = async (uid: string, sql: string, why: RegExp) => assert.rejects(() => as(uid, sql), why)

before(async () => {
  db = await freshDb()
  await db.exec(`
    insert into auth.users (id, email) values ('${A}','a-owner@a.test'),('${A2}','a-contractor@a.test'),('${B}','b-owner@b.test');
    insert into silver.orgs (id, name, owner_id, slug) values ('${OA}','Agency A','${A}','agency-a'),('${OB}','Agency B','${B}','agency-b');
    insert into silver.staff (id, full_name, email, role, org_id) values
      ('${A}','Owner A','a-owner@a.test','owner','${OA}'),('${A2}','Contractor A','a-contractor@a.test','contractor','${OA}'),('${B}','Owner B','b-owner@b.test','owner','${OB}');
    insert into silver.clients (id, full_name, org_id) values ('${CA}','Client A','${OA}'),('${CB}','Client B','${OB}');
    insert into silver.shifts (client_id, staff_id, starts_at, ends_at, org_id) values
      ('${CA}','${A2}', now(), now() + interval '2 h','${OA}'),('${CB}','${B}', now(), now() + interval '2 h','${OB}');
    insert into silver.audit_log (action, table_name, org_id) values ('x','clients','${OA}'),('y','clients','${OB}');
  `)
})

test('each owner sees only their own agency data', async () => {
  for (const t of ['clients', 'shifts', 'staff']) {
    assert.equal(await count(A, t), t === 'staff' ? 2 : 1, `A sees only A's ${t}`)
    assert.equal(await count(B, t), 1, `B sees only B's ${t}`)
  }
  assert.deepEqual((await as(A, 'select full_name from silver.clients')).map((r) => r.full_name), ['Client A'])
  // Every audit row an owner can see is their own agency's, and the other agency's rows are invisible.
  // (Strengthened 2026-11-30 with the owner's approval: the old "exactly 1 row" held only because server-side writes
  // were mis-filed under ICC, which hid A's own rows; see migration 202611300042 step 0.)
  assert.deepEqual((await as(A, 'select distinct org_id from silver.audit_log')).map((r) => r.org_id), [OA])
  assert.deepEqual((await as(B, 'select distinct org_id from silver.audit_log')).map((r) => r.org_id), [OB])
  assert.equal((await as(A, `select count(*)::int n from silver.audit_log where action = 'y'`))[0].n, 0, "A cannot see B's audit row")
})

test("an owner cannot change or delete the other agency's rows", async () => {
  await as(A, `update silver.clients set full_name = 'hacked' where id = '${CB}'`)
  await as(A, `delete from silver.clients where id = '${CB}'`)
  assert.equal((await db.query<any>(`select full_name from silver.clients where id = '${CB}'`)).rows[0].full_name, 'Client B')
})

test('an owner cannot write a row into the other agency', async () => {
  await fails(A, `insert into silver.clients (full_name, org_id) values ('planted','${OB}')`, /row-level security/)
})

test("a shift cannot link another agency's client", async () => {
  await fails(A, `insert into silver.shifts (client_id, staff_id, starts_at, ends_at, org_id) values ('${CB}','${A2}', now(), now() + interval '1 h','${OA}')`, /cross-agency link blocked/)
})

test('a contractor sees only their own visits', async () => {
  assert.equal(await count(A2, 'shifts'), 1)
  assert.equal(await count(A2, 'clients'), 1, 'only the client on their own visit')
  assert.equal(await count(A2, 'audit_log'), 0)
})

test('removed staff lose access at once, with no sign-out needed', async () => {
  await db.exec(`update silver.staff set active = false where id = '${A2}'`)
  for (const t of ['clients', 'shifts', 'staff', 'time_entries']) assert.equal(await count(A2, t), 0, `removed contractor reads ${t}`)
  await db.exec(`update silver.staff set active = true where id = '${A2}'`)
})

test('a removed owner loses the workspace at once, and getting access back restores it', async () => {
  await db.exec(`insert into silver.org_members (org_id, user_id, role) values ('${OA}','${A}','owner'),('${OB}','${B}','owner');
    insert into silver.org_folders (org_id, name) values ('${OA}','Policies A'),('${OB}','Policies B')`)
  assert.equal(await count(A, 'org_folders'), 1, 'active owner sees own folders')
  assert.equal(await count(A, 'orgs'), 1)
  await db.exec(`update silver.staff set active = false where id = '${A}'`)
  for (const t of ['org_folders', 'orgs']) assert.equal(await count(A, t), 0, `removed owner reads ${t}`)
  assert.equal(await count(B, 'org_folders'), 1, 'the other agency is unaffected')
  await db.exec(`update silver.staff set active = true where id = '${A}'`)
  assert.equal(await count(A, 'org_folders'), 1, 'restored owner sees folders again')
})

test('every table with an org_id has the agency wall (except the known membership-read tables)', async () => {
  const MEMBERSHIP_READ = ['ai_proposals', 'org_docs', 'org_events', 'org_folders', 'org_items', 'org_members']
  const r = await db.query<any>(`
    select c.relname, c.relrowsecurity rls,
      exists (select 1 from pg_policy p where p.polrelid = c.oid and not p.polpermissive and pg_get_expr(p.polqual, p.polrelid) like '%org_id%') wall
    from pg_class c where c.relnamespace = 'silver'::regnamespace and c.relkind = 'r'
      and exists (select 1 from pg_attribute a where a.attrelid = c.oid and a.attname = 'org_id' and not a.attisdropped)`)
  const open = r.rows.filter((x) => !x.rls || (!x.wall && !MEMBERSHIP_READ.includes(x.relname))).map((x) => x.relname)
  assert.deepEqual(open, [], 'tables missing the agency wall')
})

test('internal tables are closed to signed-in users', async () => {
  for (const t of ['platform_admins', 'sched_secret']) await fails(A, `select 1 from silver.${t}`, /permission denied/)
})

test('rate_hit allows up to the limit, then blocks, per key and per window', async () => {
  const hit = async (k: string, n = 3) => (await db.query<any>(`select silver.rate_hit('${k}', ${n}, interval '10 minutes') ok`)).rows[0].ok
  assert.deepEqual([await hit('a'), await hit('a'), await hit('a'), await hit('a')], [true, true, true, false])
  assert.equal(await hit('b'), true, 'another key is not affected')
  await db.exec(`update silver.rate_hits set at = now() - interval '11 minutes' where key = 'a'`)
  assert.equal(await hit('a'), true, 'old hits fall out of the window')
})

test('rate limiter is closed to signed-in users', async () => {
  await fails(A, `select 1 from silver.rate_hits`, /permission denied/)
  await fails(A, `select silver.rate_hit('x', 1, interval '1 minute')`, /permission denied/)
})

test('a manager cannot change recorded times without a reason, and the original is kept', async () => {
  const E = 'e0000000-0000-4000-8000-000000000001', O = 'e0000000-0000-4000-8000-000000000002'
  await db.exec(`insert into silver.time_entries (id, staff_id, client_id, clock_in, clock_out, org_id) values
    ('${E}','${A2}','${CA}', now() - interval '3 h', now() - interval '2 h','${OA}'),
    ('${O}','${A2}','${CA}', now() - interval '1 h', null,'${OA}')`)
  const row = async () => (await db.query<any>(`select clock_out, original_clock_out, edit_reason, edited_by from silver.time_entries where id = '${E}'`)).rows[0]
  const before = (await row()).clock_out
  await fails(A, `update silver.time_entries set clock_out = now() - interval '90 min' where id = '${E}'`, /reason is required/)
  await fails(A, `update silver.time_entries set clock_out = now() + interval '1 day', edit_reason = 'typo fix' where id = '${E}'`, /in the future/)
  await fails(A, `update silver.time_entries set clock_out = now() - interval '4 h', edit_reason = 'typo fix' where id = '${E}'`, /after clock-in/)
  await as(A, `update silver.time_entries set clock_out = now() - interval '90 min', edit_reason = 'Forgot to clock out' where id = '${E}'`)
  const r1 = await row()
  assert.equal(r1.original_clock_out.toISOString(), before.toISOString(), 'first value preserved')
  assert.equal(r1.edited_by, A)
  await fails(A, `update silver.time_entries set clock_out = now() - interval '80 min' where id = '${E}'`, /reason is required/)
  await as(A, `update silver.time_entries set clock_out = now() - interval '80 min', edit_reason = 'Client confirmed time' where id = '${E}'`)
  assert.equal((await row()).original_clock_out.toISOString(), before.toISOString(), 'still the very first value')
  await as(A, `update silver.time_entries set original_clock_out = now() where id = '${E}'`) // cannot rewrite history
  assert.equal((await row()).original_clock_out.toISOString(), before.toISOString())
  await fails(A, `update silver.time_entries set clock_out = now() - interval '10 min' where id = '${O}'`, /reason is required/)
  await as(A2, `select silver.clock_out('${O}', null, null)`) // normal clock-out needs no reason
  assert.ok((await db.query<any>(`select clock_out from silver.time_entries where id = '${O}'`)).rows[0].clock_out)
})

// QA-07: documents and exports are read through the signed-in user's own session, so the wall must hold for them too.
test("another agency's documents, invoices and visits are invisible and untouchable; contractors see no documents or invoices", async () => {
  await db.exec(`
    insert into silver.company_documents (title, path, org_id) values ('A policy','${OA}/a.pdf','${OA}');
    insert into silver.invoices (client_id, period_start, period_end, amount_cents, org_id) values ('${CA}','2026-01-01','2026-01-15',1000,'${OA}');
    insert into silver.time_entries (staff_id, client_id, clock_in, org_id) values ('${A2}','${CA}', now() - interval '3 h','${OA}');
  `)
  const total = async (t: string) => Number((await db.query<any>(`select count(*)::int n from silver.${t}`)).rows[0].n)
  const before = { company_documents: await total('company_documents'), invoices: await total('invoices'), time_entries: await total('time_entries') }
  for (const t of Object.keys(before)) {
    assert.equal(await count(A, t), before[t as keyof typeof before], `A sees all its ${t}`)
    assert.equal(await count(B, t), 0, `B must not see A's ${t}`)
  }
  for (const q of [`update silver.company_documents set title = 'hacked'`, `delete from silver.invoices`, `delete from silver.time_entries`])
    await as(B, q).catch(() => null) // refused outright or matches no rows: either way nothing may change
  assert.equal((await db.query<any>(`select title from silver.company_documents`)).rows[0].title, 'A policy')
  assert.equal(await total('invoices'), before.invoices)
  assert.equal(await total('time_entries'), before.time_entries)
  assert.equal(await count(A2, 'company_documents'), 0, 'contractor sees no documents')
  assert.equal(await count(A2, 'invoices'), 0, 'contractor sees no invoices')
})

// QA-07: two people answering "yes" to the same open visit. The app claims with `update ... where staff_id is null`: only one can win.
test('an open visit can be claimed by only one of two simultaneous replies', async () => {
  const [{ id }] = (await db.query<{ id: string }>(`insert into silver.shifts (client_id, staff_id, starts_at, ends_at, org_id) values ('${CA}', null, now() + interval '1 day', now() + interval '1 day 2 h', '${OA}') returning id`)).rows
  const claim = (who: string) => db.query(`update silver.shifts set staff_id = '${who}' where id = '${id}' and staff_id is null returning id`)
  const results = await Promise.all([claim(A), claim(A2)])
  assert.deepEqual(results.map((r) => r.rows.length).sort(), [0, 1])
})
