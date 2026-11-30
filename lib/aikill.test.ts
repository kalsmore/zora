import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { aiKilled } from './aikill'

const stub = (res: unknown, boom = false) => ({ from: () => ({ select: () => ({ eq: () => ({ maybeSingle: async () => { if (boom) throw new Error('db down'); return res } }) }) }) }) as any

test('kill switch: on stops AI, off lets it run, and any doubt stops it', async () => {
  assert.equal(await aiKilled(stub({ data: { value: 'on' }, error: null })), true)
  assert.equal(await aiKilled(stub({ data: null, error: null })), false)
  assert.equal(await aiKilled(stub({ data: { value: 'off' }, error: null })), false)
  assert.equal(await aiKilled(stub({ data: null, error: { code: '57P01' } })), true)
  assert.equal(await aiKilled(stub(null, true)), true)
})

test('every AI path asks the kill switch first', () => {
  for (const f of ['lib/briefing.ts', 'lib/orgreview.ts', 'lib/pdfreview.ts', 'lib/agent.ts']) assert.match(readFileSync(f, 'utf8'), /aiKilled\(/, f)
})
