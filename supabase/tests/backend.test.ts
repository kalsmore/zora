import test, { before } from 'node:test'
import assert from 'node:assert/strict'
import type { PGlite } from '@electric-sql/pglite'
import { freshDb } from './harness'

// Backend audit B5: clock times are a pay and EVV record. A change made by the server (no signed-in user, e.g. an
// approved AI correction) must give a reason and keep the original time, exactly like a manager's change.
const U = '0000000c-0000-4000-8000-0000000000b5', O = 'cccccccc-0000-4000-8000-0000000000b5', C = 'cc000000-0000-4000-8000-0000000000b5'
const E = 'eb000000-0000-4000-8000-0000000000b5'
let db: PGlite
const q = async (sql: string) => (await db.query<any>(sql)).rows

before(async () => {
  db = await freshDb()
  await db.exec(`
    insert into auth.users (id, email) values ('${U}','c@c.test');
    insert into silver.orgs (id, name, owner_id, slug) values ('${O}','Agency C','${U}','agency-c');
    insert into silver.staff (id, full_name, email, role, org_id) values ('${U}','Carer C','c@c.test','contractor','${O}');
    insert into silver.clients (id, full_name, org_id) values ('${C}','Client C','${O}');
    insert into silver.time_entries (id, staff_id, client_id, clock_in, clock_out, org_id) values ('${E}','${U}','${C}', now() - interval '5 h', null,'${O}');
  `)
})

test('a server-side clock-out change without a reason is refused', async () => {
  await assert.rejects(() => q(`update silver.time_entries set clock_out = now() - interval '1 h' where id = '${E}'`), /reason is required/)
})

test('with a reason it is saved, marked as edited, and later edits keep the very first value', async () => {
  await q(`update silver.time_entries set clock_out = now() - interval '1 h', edit_reason = 'Closed at the scheduled end (approved AI proposal)' where id = '${E}'`)
  const r = (await q(`select clock_out, original_clock_out, edit_reason, edited_at, edited_by from silver.time_entries where id = '${E}'`))[0]
  assert.equal(r.original_clock_out, null, 'the visit was still open: nothing earlier to keep')
  assert.ok(r.edited_at, 'marked as edited')
  assert.equal(r.edited_by, null, 'no person: the server')
  const first = r.clock_out
  await q(`update silver.time_entries set clock_out = now() - interval '50 min', edit_reason = 'Second correction by the server' where id = '${E}'`)
  assert.equal((await q(`select original_clock_out from silver.time_entries where id = '${E}'`))[0].original_clock_out.toISOString(), first.toISOString())
})

test('the staff member closing their own open visit still needs no reason', async () => {
  const E2 = 'eb000000-0000-4000-8000-0000000000b6'
  await q(`insert into silver.time_entries (id, staff_id, client_id, clock_in, clock_out, org_id) values ('${E2}','${U}','${C}', now() - interval '30 min', null,'${O}')`)
  await db.exec(`select set_config('request.jwt.claim.sub', '${U}', false)`)
  await q(`select silver.clock_out('${E2}', null, null)`)
  await db.exec(`select set_config('request.jwt.claim.sub', '', false)`)
  assert.ok((await q(`select clock_out from silver.time_entries where id = '${E2}'`))[0].clock_out)
})
