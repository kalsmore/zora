import test, { before } from 'node:test'
import assert from 'node:assert/strict'
import type { PGlite } from '@electric-sql/pglite'
import { freshDb } from './harness'

// #11: the sign-in limiter must be atomic per key (an advisory lock serialises callers) and the sweep must use an index.
let db: PGlite
before(async () => { db = await freshDb() })

test('rate_hit takes a per-key lock so simultaneous callers cannot all slip under the limit', async () => {
  const { rows } = await db.query<{ def: string }>(`select pg_get_functiondef('silver.rate_hit(text,int,interval)'::regprocedure) def`)
  assert.match(rows[0].def, /pg_advisory_xact_lock/)
})

test('old hits are swept through an index on time', async () => {
  const { rows } = await db.query<{ n: number }>(`select count(*)::int n from pg_indexes where schemaname = 'silver' and tablename = 'rate_hits' and indexdef ~ '\\(at\\)'`)
  assert.equal(rows[0].n, 1)
})

test('the limit still holds after the change', async () => {
  const hit = async () => (await db.query<any>(`select silver.rate_hit('k', 2, interval '10 minutes') ok`)).rows[0].ok
  assert.deepEqual([await hit(), await hit(), await hit()], [true, true, false])
})
