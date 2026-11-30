import test, { before } from 'node:test'
import assert from 'node:assert/strict'
import type { PGlite } from '@electric-sql/pglite'
import { freshDb } from './harness'

// AI supervisor tables on the real migrations (throwaway Postgres, never production).
const A = '0000000a-0000-4000-8000-0000000005a1', AO = '0000000a-0000-4000-8000-0000000005a2', AC = '0000000a-0000-4000-8000-0000000005a3', B = '0000000b-0000-4000-8000-0000000005b1'
const OA = 'aaaaaaaa-0000-4000-8000-0000000005a1', OB = 'bbbbbbbb-0000-4000-8000-0000000005b1'
let db: PGlite
async function as<T = any>(uid: string, sql: string) {
  await db.exec(`select set_config('request.jwt.claim.sub', '${uid}', false); set role authenticated`)
  try { return (await db.query<T>(sql)).rows } finally { await db.exec(`reset role; select set_config('request.jwt.claim.sub', '', false)`) }
}
const q = async <T = any>(sql: string) => (await db.query<T>(sql)).rows

before(async () => {
  db = await freshDb()
  await db.exec(`
    insert into auth.users (id, email) values ('${A}','a@a.test'),('${AO}','ao@a.test'),('${AC}','ac@a.test'),('${B}','b@b.test');
    insert into silver.orgs (id, name, owner_id, slug) values ('${OA}','Agency A','${A}','sa'),('${OB}','Agency B','${B}','sb');
    insert into silver.staff (id, full_name, email, role, org_id) values ('${A}','Owner A','a@a.test','owner','${OA}'),('${AO}','Office A','ao@a.test','office','${OA}'),('${AC}','Contractor A','ac@a.test','contractor','${OA}'),('${B}','Owner B','b@b.test','owner','${OB}');
    insert into silver.ai_notes (org_id, kind, severity, status, dedupe, title, body, actor) values
      ('${OA}','incident','high','open','del:x:2026-11-30','Bulk deletion','25 records deleted by one person in an hour.','${AC}'),
      ('${OB}','activity','info','noted','act:2026-11-30T10','Activity','12 changes by 2 people.',null);
  `)
})

test('P1: the agent bookkeeping and supervisor settings are accepted (they were silently rejected)', async () => {
  for (const k of ['agent_last_run', 'alert_hash', 'alert_slot', 'supervisor', 'supervisor_seen', 'supervisor_daily'])
    await q(`insert into silver.settings (org_id, key, value) values ('${OA}', '${k}', '${'x'.repeat(k === 'alert_hash' ? 1500 : 20)}')`)
  await assert.rejects(q(`insert into silver.settings (org_id, key, value) values ('${OA}', 'brand', '${'x'.repeat(61)}')`)) // names keep their 60-character limit
  await assert.rejects(q(`insert into silver.settings (org_id, key, value) values ('${OA}', 'anything_else', 'x')`)) // still a closed list
})

test('P1: a phone-call record is stored once, so a repeated webhook is recognised as a duplicate (23505), not refused (23514)', async () => {
  await q(`insert into silver.settings (org_id, key, value) values ('${OA}', 'retell_seen:call_123', now()::text)`)
  await assert.rejects(q(`insert into silver.settings (org_id, key, value) values ('${OA}', 'retell_seen:call_123', now()::text)`), (e: any) => e.code === '23505')
})

test('supervisor notes: the agency wall holds and only the owner or an admin can read them', async () => {
  assert.equal((await as(A, `select title from silver.ai_notes`)).length, 1) // own agency only
  assert.equal((await as(B, `select title from silver.ai_notes`))[0].title, 'Activity')
  assert.equal((await as(AO, `select title from silver.ai_notes`)).length, 0) // office staff: security incidents are not theirs
  assert.equal((await as(AC, `select title from silver.ai_notes`)).length, 0)
  await assert.rejects(as(A, `insert into silver.ai_notes (kind, dedupe, title, body) values ('activity','x','t','b')`)) // only the server writes
  await assert.rejects(as(A, `update silver.ai_notes set status = 'resolved'`))
})

test('one note per finding: the same dedupe key cannot be filed twice in an agency, but may in another', async () => {
  await assert.rejects(q(`insert into silver.ai_notes (org_id, kind, dedupe, title, body) values ('${OA}','incident','del:x:2026-11-30','t','b')`))
  await q(`insert into silver.ai_notes (org_id, kind, dedupe, title, body) values ('${OB}','incident','del:x:2026-11-30','t','b')`)
})

test('a note cannot name a person from another agency', async () => {
  await assert.rejects(q(`insert into silver.ai_notes (org_id, kind, dedupe, title, body, actor) values ('${OA}','incident','cross','t','b','${B}')`))
})
