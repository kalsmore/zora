// Launch blockers from the 2026-12-02 audit. Each test failed before its fix.
import test from 'node:test'
import assert from 'node:assert/strict'
import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs'
import { join } from 'node:path'

const src = (p: string) => readFileSync(join(process.cwd(), p), 'utf8')

test('authorizations: the date check accepts a real ISO date and rejects junk', () => {
  const lit = src('app/authorizations/page.tsx').match(/const ISO = \/(.+)\/\s*$/m)
  assert.ok(lit, 'ISO regex literal not found')
  const ISO = new RegExp(lit[1])
  assert.equal(ISO.test('2026-12-02'), true)
  for (const bad of ['dddd-dd-dd', '2026-1-2', '12/02/2026', '']) assert.equal(ISO.test(bad), false, bad)
})

test('CSV reports go through me(), so two-step sign-in, subscription and agency checks apply', () => {
  const s = src('app/reports/[kind]/route.ts')
  assert.match(s, /await me\(\)/)
  assert.doesNotMatch(s, /auth\.getUser\(/)
})

test('contractors can read & sign assigned items in the field app they are sent to', () => {
  const s = src('app/field/page.tsx')
  assert.match(s, /sign_requirement/)
  assert.match(s, /from\('requirements'\)/)
})

const files = (d: string): string[] => readdirSync(d).flatMap((f) => { const p = join(d, f); return statSync(p).isDirectory() ? files(p) : [p] })

test('no page hard-codes another agency\'s binder id', () => {
  for (const f of files('app').filter((f) => /\.tsx?$/.test(f)))
    assert.doesNotMatch(readFileSync(f, 'utf8'), /binder_id['"]?\s*[:,]\s*\d+/, f)
})

test('a new agency starts with compliance binders', () => {
  const dir = 'supabase/migrations'
  const last = readdirSync(dir).filter((f) => f.endsWith('.sql') && /function silver\.create_agency/.test(readFileSync(join(dir, f), 'utf8'))).sort().pop()!
  const body = readFileSync(join(dir, last), 'utf8').split(/function silver\.create_agency/)[1].split(/\$\$;/)[0]
  assert.match(body, /insert into (silver\.)?binders/i, last)
})

test('the sample Fernly dashboard is not shipped', () => {
  assert.equal(existsSync('app/fernly'), false)
})
