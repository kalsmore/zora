import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'

// Backend audit 2026-11-30: shared helpers must work on the agency they are handed, never silently on ICC.
const src = (f: string) => readFileSync(f, 'utf8')

// A stand-in database client: records the tables it is asked for and answers every query with no rows.
// If a helper ignored it and built its own ICC client, that would need real credentials and throw here.
function fake() {
  const tables: string[] = []
  const chain: any = new Proxy(() => chain, { get: (_t, p) => (p === 'then' ? (ok: (v: unknown) => void) => ok({ data: [], error: null, count: 0 }) : () => chain) })
  return { client: { from: (t: string) => { tables.push(t); return chain } } as any, tables }
}

test('B1: the page-issues list reads only the agency it is given', async () => {
  const { siteIssues, siteFixes } = await import('./sitecheck')
  const f = fake()
  assert.deepEqual(await siteIssues(f.client), [])
  assert.deepEqual(await siteFixes(f.client), [])
  assert.ok(f.tables.includes('clients') && f.tables.includes('staff'))
  assert.match(src('app/api/kb/route.ts'), /siteIssues\(await mine\(\)\)/)
})

test('B2: invoices and AI workflow logs are written to the caller\'s agency', async () => {
  const { draftInvoices, complianceScan, clinicalReview } = await import('./workflows')
  for (const run of [(c: any) => draftInvoices(c), (c: any) => complianceScan(c, c), (c: any) => clinicalReview(c, c)]) {
    const f = fake()
    await run(f.client)
    assert.ok(f.tables.includes('ai_actions'), 'the log goes through the given client')
  }
  assert.doesNotMatch(src('lib/workflows.ts'), /icc\(\)/)
  assert.match(src('app/billing/page.tsx'), /draftInvoices\(await mine\(\)\)/)
  assert.match(src('app/ai/page.tsx'), /await mine\(\)/)
})

test('B3: a High Zova-Log alerts the filing agency\'s own staff', async () => {
  const { alertHighTlog } = await import('./alerts')
  process.env.SMS_ALERTS_ENABLED = '1'; delete process.env.DEMO_MODE
  const f = fake()
  await alertHighTlog(f.client)
  delete process.env.SMS_ALERTS_ENABLED
  assert.ok(f.tables.includes('staff'))
  assert.match(src('app/tlogs/new/page.tsx'), /alertHighTlog\(await mine\(\)\)/)
})

test('B4: a binder upload starts the ICC document review only for ICC', () => {
  assert.match(src('app/binders/actions.ts'), /if \(await iccOnly\(\)\) await scanBinderPdfs\(\)/)
})

test('B5: an approved AI clock-out correction records why', () => {
  assert.match(src('lib/agent.ts'), /update\(\{ clock_out: at, edit_reason: /)
})

test('B6: the 15-minute job also runs the visit reminders and the missing-briefing check', () => {
  const r = src('app/api/agent/route.ts')
  assert.match(r, /runReminders\(a\)/) // per agency since the automation change
  assert.match(r, /checkBriefing\(\)/)
})

test('every environment variable the code reads is documented in docs/ENVIRONMENT.md', () => {
  const { readdirSync, statSync } = require('node:fs') as typeof import('node:fs'), { join } = require('node:path') as typeof import('node:path')
  const walk = (d: string): string[] => readdirSync(d).flatMap((f) => { const p = join(d, f); return statSync(p).isDirectory() ? walk(p) : /\.(ts|tsx)$/.test(f) && !/\.test\./.test(f) ? [p] : [] })
  const used = new Set<string>()
  for (const f of [...walk('app'), ...walk('lib'), ...walk('components'), 'proxy.ts', 'instrumentation.ts', 'next.config.ts']) {
    const s = src(f)
    for (const m of s.matchAll(/env\.([A-Z][A-Z0-9_]+)/g)) used.add(m[1])
    for (const m of s.matchAll(/on\('([A-Z][A-Z0-9_]+)'\)/g)) used.add(m[1]) // alerts.ts switches
  }
  const doc = src('docs/ENVIRONMENT.md'), missing = [...used].filter((v) => !['NODE_ENV', 'NEXT_RUNTIME'].includes(v) && !doc.includes('`' + v + '`'))
  assert.deepEqual(missing, [])
})
