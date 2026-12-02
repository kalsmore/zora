import test from 'node:test'
import assert from 'node:assert/strict'
import { readdirSync, readFileSync, statSync } from 'node:fs'
import { join } from 'node:path'

test('saved() passes a successful write through', async () => {
  const { saved } = await import('./saved')
  const r = await saved(Promise.resolve({ data: [1], error: null }), 'x')
  assert.deepEqual(r.data, [1])
})

test('saved() stops on a failed write with a message that shows no internals', async () => {
  const { saved } = await import('./saved')
  const quiet = console.error; console.error = () => {}
  try {
    await assert.rejects(saved(Promise.resolve({ data: null, error: { code: '42501', message: 'permission denied for table secret_stuff' } }), 'x'), (e: Error) => !/secret_stuff|42501/.test(e.message))
  } finally { console.error = quiet }
})

// Side records (audit trail, undo history, folder activity) may be best effort; everything a person asked for must be checked.
const SIDE = new Set(['audit_log', 'org_events', 'undo_log'])
const files = (d: string): string[] => readdirSync(d).flatMap((f) => { const p = join(d, f); return statSync(p).isDirectory() ? files(p) : [p] })

test('no page or action ignores the result of a database write', () => {
  const bad: string[] = []
  for (const f of files('app').filter((f) => /\.tsx?$/.test(f))) readFileSync(f, 'utf8').split('\n').forEach((line, i) => {
    const m = line.match(/^\s*(?:if \([^)]*\) )?await [^=]*\.from\('([a-z_]+)'\)\.(?:insert|update|delete|upsert)\(/)
    if (m && !/error|saved\(/.test(line) && !SIDE.has(m[1]) && !/best effort/.test(line)) bad.push(`${f}:${i + 1} ${m[1]}`)
  })
  assert.deepEqual(bad, [])
})
