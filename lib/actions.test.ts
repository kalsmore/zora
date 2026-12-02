import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync, readdirSync, statSync } from 'node:fs'
import { join } from 'node:path'

// Backend audit 2026-12-01 (S2): no false "saved". A server action that writes must look at the result.
process.env.SUPABASE_SERVICE_ROLE_KEY ??= 'x'

test('wrote(): a database error, or a required row that was not changed, is a failure', async () => {
  const { wrote } = await import('./act')
  assert.equal(wrote({ error: null }), true)
  assert.equal(wrote({ error: { code: '42501' } }), false)
  assert.equal(wrote({ error: null, data: [] }, true), false, 'an update that matched nothing did not happen')
  assert.equal(wrote({ error: null, data: null }, true), false)
  assert.equal(wrote({ error: null, data: [{ id: 1 }] }, true), true)
  assert.equal(wrote({ error: null, data: { id: 1 } }, true), true)
})

test('must(): a failed write sends the person back with a signed error, and logs no record text', async () => {
  const { must } = await import('./act')
  const { unfl } = await import('./flash')
  const logged: string[] = [], orig = console.error
  console.error = (...a: unknown[]) => { logged.push(a.join(' ')) }
  try {
    must({ error: null }, '/x', 'never shown') // success: nothing happens
    let to = ''
    try { must({ error: { code: '23505', message: 'Key (email)=(pat@example.test) exists' } }, '/billing', 'The invoice was not updated.') } catch (e) { to = String((e as { digest?: string }).digest) }
    assert.match(to, /NEXT_REDIRECT/)
    const url = new URL(to.split(';').find((p) => p.startsWith('/'))!, 'http://x')
    assert.equal(url.pathname, '/billing')
    assert.equal(unfl(url.searchParams.get('err') ?? ''), 'The invoice was not updated.')
    assert.ok(logged.some((l) => /code=23505/.test(l)))
    assert.ok(!logged.some((l) => /pat@example/.test(l)), 'no record values in the log')
    let to2 = ''
    try { must({ error: null, data: [] }, '/binders/3?tab=1', 'Nothing changed.', { rows: true }) } catch (e) { to2 = String((e as { digest?: string }).digest) }
    assert.match(to2, /\/binders\/3\?tab=1&err=/)
  } finally { console.error = orig }
})

// Every write in a page, server action or route under app/ uses its result. Exceptions are listed with the reason.
const ALLOW: [file: string, snippet: string, why: string][] = [
  ['app/messages/page.tsx', "update({ read_at", 'read receipt while the page renders; a miss only leaves the thread unread'],
  ['app/api/agent/route.ts', "key: 'agent_last_run'", 'scheduler bookkeeping (fair agency order); retried every 15 minutes'],
  ['app/sign/[token]/file/route.ts', "status: 'viewed'", 'first-view marker; the signer must still get the document if it fails'],
]
const files = (d: string): string[] => readdirSync(d).flatMap((f) => { const p = join(d, f); return statSync(p).isDirectory() ? files(p) : /\.(ts|tsx)$/.test(f) ? [p] : [] })

test('no page, action or route ignores the result of a database write', () => {
  const bad: string[] = []
  for (const f of files('app')) {
    const rel = f.replace(/\\/g, '/')
    readFileSync(f, 'utf8').split('\n').forEach((line, i) => {
      if (!/^\s*(if \(.*?\) )?await [^=]*\.from\([^)]*\)\.(insert|update|upsert|delete)\(/.test(line)) return
      // lib/saved.ts (from the parallel fix on fix/audit-should-fix) also checks the result: it stops with the error page.
      if (/await saved\(/.test(line)) return
      if (ALLOW.some(([af, snip]) => af === rel && line.includes(snip))) return
      bad.push(`${rel}:${i + 1}`)
    })
  }
  assert.deepEqual(bad, [], 'check the result with must()/wrote() from lib/act.ts, or add a reasoned ALLOW entry')
})

test('the shared outcome banner is used on every page whose actions report through lib/act.ts', () => {
  for (const f of files('app')) {
    const s = readFileSync(f, 'utf8')
    if (/from '@\/lib\/act'/.test(s) && /export default async function/.test(s)) assert.match(s, /<Flash q=|unfl\(/, f)
  }
})
