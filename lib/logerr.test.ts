import test from 'node:test'
import assert from 'node:assert/strict'
import { readdirSync, readFileSync, statSync } from 'node:fs'
import { join } from 'node:path'
import { logErr } from './redact'

const PHI = 'Jane Doe jane.doe@gmail.com 612-555-0142 123456789012'

function capture(fn: () => void) {
  const out: string[] = []
  const keep = { e: console.error, w: console.warn, l: console.log }
  const grab = (...a: unknown[]) => { out.push(a.map(String).join(' ')) }
  console.error = console.warn = console.log = grab
  try { fn() } finally { console.error = keep.e; console.warn = keep.w; console.log = keep.l }
  return out.join('\n')
}

test('logErr never prints raw provider text or client details', () => {
  const shapes: unknown[] = [
    new Error(`provider said: ${PHI}`),
    `plain string ${PHI}`,
    { code: '23505', message: `Key (full_name)=(Jane Doe) already exists ${PHI}` },
    { toString: () => PHI },
  ]
  for (const s of shapes) {
    const out = capture(() => logErr('label', s))
    assert.match(out, /label/)
    assert.doesNotMatch(out, /Jane|Doe|gmail|555|0142|123456789/, out)
  }
})

test('logErr keeps the db error code and survives null', () => {
  assert.match(capture(() => logErr('x', { code: '23505', message: 'dup' })), /23505/)
  assert.doesNotThrow(() => capture(() => logErr('x', null)))
})

// Guard: no console call in app code may print a raw error message.
function files(dir: string): string[] {
  return readdirSync(dir).flatMap((f) => {
    const p = join(dir, f)
    if (f === 'node_modules' || f === '.next') return []
    return statSync(p).isDirectory() ? files(p) : /\.(ts|tsx)$/.test(f) && !/\.test\./.test(f) ? [p] : []
  })
}
test('no console call prints .message or String(e)', () => {
  const bad: string[] = []
  for (const f of [...files('app'), ...files('lib'), ...files('components'), 'proxy.ts']) {
    if (f === join('lib', 'redact.ts')) continue
    readFileSync(f, 'utf8').split('\n').forEach((line, i) => {
      if (/console\.(error|warn|log)\(/.test(line) && /\.message|String\(|\bstack\b/.test(line)) bad.push(`${f}:${i + 1}`)
    })
  }
  assert.deepEqual(bad, [])
})
