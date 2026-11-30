import test, { before } from 'node:test'
import assert from 'node:assert/strict'
import type { PGlite } from '@electric-sql/pglite'
import { freshDb } from './harness'

let db: PGlite
before(async () => { db = await freshDb() })
const can = async (role: string, what: string) => (await db.query<{ ok: boolean }>(what.replaceAll('$R', role))).rows[0].ok

test('only the service role can read platform_admins', async () => {
  for (const r of ['anon', 'authenticated'])
    assert.equal(await can(r, `select has_table_privilege('$R','silver.platform_admins','select') ok`), false, r)
  assert.equal(await can('service_role', `select has_table_privilege('$R','silver.platform_admins','select') ok`), true)
})

test('time_entry_edit() is a trigger helper: nobody can call it through the API', async () => {
  for (const r of ['anon', 'authenticated'])
    assert.equal(await can(r, `select has_function_privilege('$R','silver.time_entry_edit()','execute') ok`), false, r)
})

test('platform_flags (the AI kill switch) is closed to signed-in users', async () => {
  for (const r of ['anon', 'authenticated'])
    assert.equal(await can(r, `select has_table_privilege('$R','silver.platform_flags','select') or has_table_privilege('$R','silver.platform_flags','insert') or has_table_privilege('$R','silver.platform_flags','update') ok`), false, r)
  assert.equal(await can('service_role', `select has_table_privilege('$R','silver.platform_flags','select') ok`), true)
})

test('platform_errors (the platform-wide error log) is closed to signed-in users and visitors', async () => {
  const db2 = (await import('./harness')).freshDb
  const d = await db2()
  await d.exec(`set role authenticated`)
  await assert.rejects(() => d.query('select 1 from silver.platform_errors'), /permission denied/)
  await d.exec(`reset role; set role anon`)
  await assert.rejects(() => d.query('select 1 from silver.platform_errors'), /permission denied/)
})
