import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { seedTarget } from './e2eguard'

const TEST = 'https://abcdefghijklmnopqrst.supabase.co', PROD = 'https://zyxwvutsrqponmlkjihg.supabase.co'

test('the test seed runs locally, or on a named hosted test project, and never on production', () => {
  assert.equal(seedTarget('http://127.0.0.1:54321'), 'local')
  assert.equal(seedTarget('http://localhost:54321'), 'local')
  assert.equal(seedTarget(TEST, 'abcdefghijklmnopqrst', PROD), 'hosted')
  assert.throws(() => seedTarget(TEST), /E2E_ALLOW_PROJECT/) // not named
  assert.throws(() => seedTarget(TEST, 'otherprojectrefxxxxx', PROD), /E2E_ALLOW_PROJECT/) // a different project named
  assert.throws(() => seedTarget(TEST, 'abcdefghijklmnopqrst'), /E2E_PROD_SUPABASE_URL/) // cannot prove it is not production
  assert.throws(() => seedTarget(PROD, 'zyxwvutsrqponmlkjihg', PROD), /production/) // production, even when named
  assert.throws(() => seedTarget('https://example.com', 'x', PROD), /local Supabase or a named hosted/)
})

test('the seed uses the guard', () => {
  const s = readFileSync('e2e/seed.ts', 'utf8')
  assert.match(s, /seedTarget\(URL, process\.env\.E2E_ALLOW_PROJECT, process\.env\.E2E_PROD_SUPABASE_URL\)/)
})
