import test, { before } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync, readdirSync } from 'node:fs'
import { join } from 'node:path'
import type { PGlite } from '@electric-sql/pglite'
import { freshDb } from './harness'

// silver.log_read(t, rid) records who opened a record. It only accepts known labels (so the log cannot be flooded),
// and it drops anything else WITHOUT an error. So a label the app uses but the database does not accept means reads
// that are silently never recorded. These tests tie the two lists together.
const O = 'aaaaaaaa-0000-4000-8000-0000000000a1', U = '0000000a-0000-4000-8000-0000000000a1', X = '0000000a-0000-4000-8000-0000000000a2'
let db: PGlite

async function as<T = any>(uid: string, sql: string) {
  await db.exec(`select set_config('request.jwt.claim.sub', '${uid}', false); set role authenticated`)
  try { return (await db.query<T>(sql)).rows } finally { await db.exec('reset role') }
}
const logged = async (t: string) => Number((await db.query<{ n: number }>(`select count(*)::int n from silver.audit_log where action = 'read' and table_name = '${t}'`)).rows[0].n)

// Every literal label passed to log_read anywhere in the app (template labels like `export:${kind}` are checked below).
function labelsInCode() {
  const files = (d: string): string[] => readdirSync(d, { withFileTypes: true }).flatMap((e) => e.isDirectory() ? files(join(d, e.name)) : /\.tsx?$/.test(e.name) ? [join(d, e.name)] : [])
  const found = new Set<string>()
  for (const f of [...files('app'), ...files('lib'), ...files('components')]) {
    for (const m of readFileSync(f, 'utf8').matchAll(/log_read',\s*\{\s*t:\s*'([^']+)'/g)) found.add(m[1])
  }
  return [...found].sort()
}

before(async () => {
  db = await freshDb()
  await db.exec(`
    insert into auth.users (id, email) values ('${U}','office@a.test'),('${X}','gone@a.test');
    insert into silver.orgs (id, name, owner_id, slug) values ('${O}','Agency A','${U}','agency-audit');
    insert into silver.staff (id, full_name, email, role, org_id, active) values
      ('${U}','Office A','office@a.test','office','${O}',true),('${X}','Former A','gone@a.test','office','${O}',false);
  `)
})

test('P1: every label the app passes to log_read is recorded (a document download was silently not logged)', async () => {
  const labels = labelsInCode()
  assert.ok(labels.length >= 3, `found labels: ${labels}`)
  for (const t of labels) {
    await as(U, `select silver.log_read('${t}', 'row-1')`)
    assert.equal(await logged(t), 1, `log_read('${t}') wrote no audit row`)
  }
})

test('CSV exports are recorded under export:<kind>', async () => {
  for (const k of ['visits', 'binders', 'invoices', 'staff']) {
    await as(U, `select silver.log_read('export:${k}', 'csv')`)
    assert.equal(await logged(`export:${k}`), 1, k)
  }
})

test('unknown labels and deactivated staff write nothing (the log cannot be flooded)', async () => {
  await as(U, `select silver.log_read('anything at all', 'x')`)
  assert.equal(await logged('anything at all'), 0)
  const before = Number((await db.query<{ n: number }>(`select count(*)::int n from silver.audit_log`)).rows[0].n)
  await as(X, `select silver.log_read('clients', 'x')`)
  assert.equal(Number((await db.query<{ n: number }>(`select count(*)::int n from silver.audit_log`)).rows[0].n), before)
})
