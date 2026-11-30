import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { NextRequest } from 'next/server'

process.env.NEXT_PUBLIC_SUPABASE_URL = 'http://127.0.0.1:1'
process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY = 'x'

// BE-10: the public demo and the contractor preview exist only where ENABLE_DEMO_ROUTES=true (a separate sales deployment).
test('demoOn is true only for the exact string "true"', async () => {
  const { demoOn } = await import('./demo')
  for (const v of [undefined, '', '1', 'TRUE', 'yes', 'false']) { if (v === undefined) delete process.env.ENABLE_DEMO_ROUTES; else process.env.ENABLE_DEMO_ROUTES = v; assert.equal(demoOn(), false, String(v)) }
  process.env.ENABLE_DEMO_ROUTES = 'true'; assert.equal(demoOn(), true)
})

test('proxy answers 404 for /demo and /contractor-preview when demo routes are off, and lets /demo through when on', async () => {
  const { proxy } = await import('../proxy')
  delete process.env.ENABLE_DEMO_ROUTES
  for (const p of ['/demo', '/contractor-preview']) assert.equal((await proxy(new NextRequest(`http://x${p}`))).status, 404, p)
  process.env.ENABLE_DEMO_ROUTES = 'true'
  const on = await proxy(new NextRequest('http://x/demo'))
  assert.equal(on.status, 200)
  delete process.env.ENABLE_DEMO_ROUTES
})

test('the pages themselves also refuse (proxy is routing only) and are not prerendered', () => {
  for (const f of ['app/demo/page.tsx', 'app/contractor-preview/page.tsx']) {
    const s = readFileSync(f, 'utf8')
    assert.match(s, /demoOn\(\)/, f)
    assert.match(s, /notFound\(\)/, f)
    assert.match(s, /export const dynamic = 'force-dynamic'/, f)
  }
})
