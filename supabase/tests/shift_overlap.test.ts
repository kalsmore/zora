import test, { before } from 'node:test'
import assert from 'node:assert/strict'
import type { PGlite } from '@electric-sql/pglite'
import { freshDb } from './harness'

// Backend audit 2026-12-01 (S1): a caregiver must never be booked on two visits at once. The app checked this before
// writing, but two managers (or a manager and the AI agent) assigning at the same moment could both pass the check.
// The database now refuses the overlap itself, so every path (Coverage, open-shift approval, AI cover, undo) is covered.
const O = 'dddddddd-0000-4000-8000-0000000000d1', U = '0000000d-0000-4000-8000-0000000000d1', U2 = '0000000d-0000-4000-8000-0000000000d2'
const C = 'dc000000-0000-4000-8000-0000000000d1', S1 = 'd5000000-0000-4000-8000-0000000000d1'
let db: PGlite
const q = async (sql: string) => (await db.query<any>(sql)).rows
const shift = (id: string, staff: string | null, from: string, to: string) =>
  q(`insert into silver.shifts (id, client_id, staff_id, starts_at, ends_at, org_id) values ('${id}','${C}',${staff ? `'${staff}'` : 'null'},'${from}','${to}','${O}')`)

before(async () => {
  db = await freshDb()
  await db.exec(`
    insert into auth.users (id, email) values ('${U}','d1@d.test'), ('${U2}','d2@d.test');
    insert into silver.orgs (id, name, owner_id, slug) values ('${O}','Agency D','${U}','agency-d');
    insert into silver.staff (id, full_name, email, role, org_id) values ('${U}','Carer D1','d1@d.test','contractor','${O}'), ('${U2}','Carer D2','d2@d.test','contractor','${O}');
    insert into silver.clients (id, full_name, org_id) values ('${C}','Client D','${O}');
  `)
  await shift(S1, U, '2030-01-01T09:00:00Z', '2030-01-01T12:00:00Z')
})

test('a second visit that overlaps the caregiver\'s booked visit is refused', async () => {
  await assert.rejects(() => shift('d5000000-0000-4000-8000-0000000000d2', U, '2030-01-01T11:00:00Z', '2030-01-01T13:00:00Z'), /already has a visit/)
})

test('assigning an open visit that overlaps is refused, and the visit stays open', async () => {
  const id = 'd5000000-0000-4000-8000-0000000000d3'
  await shift(id, null, '2030-01-01T10:00:00Z', '2030-01-01T11:00:00Z') // open shifts never clash
  await assert.rejects(() => q(`update silver.shifts set staff_id = '${U}' where id = '${id}'`), /already has a visit/)
  assert.equal((await q(`select staff_id from silver.shifts where id = '${id}'`))[0].staff_id, null)
})

test('moving a booked visit onto another of the same caregiver\'s visits is refused', async () => {
  const id = 'd5000000-0000-4000-8000-0000000000d4'
  await shift(id, U, '2030-01-01T14:00:00Z', '2030-01-01T15:00:00Z')
  await assert.rejects(() => q(`update silver.shifts set starts_at = '2030-01-01T11:30:00Z' where id = '${id}'`), /already has a visit/)
})

test('back-to-back visits, another caregiver, and editing a visit in place are all allowed', async () => {
  await shift('d5000000-0000-4000-8000-0000000000d5', U, '2030-01-01T12:00:00Z', '2030-01-01T13:00:00Z') // starts when S1 ends
  await shift('d5000000-0000-4000-8000-0000000000d6', U2, '2030-01-01T09:00:00Z', '2030-01-01T12:00:00Z')
  await q(`update silver.shifts set ends_at = '2030-01-01T11:45:00Z' where id = '${S1}'`) // its own time never clashes with itself
  await q(`update silver.shifts set staff_id = null where id = '${S1}'`) // unassigning is always allowed
})
