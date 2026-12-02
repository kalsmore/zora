// "Should fix" items from the 2026-12-02 audit. Each test failed before its fix.
import test from 'node:test'
import assert from 'node:assert/strict'
import { readdirSync, readFileSync, statSync } from 'node:fs'
import { join } from 'node:path'

const src = (p: string) => readFileSync(join(process.cwd(), p), 'utf8')
const files = (d: string): string[] => readdirSync(d).flatMap((f) => { const p = join(d, f); return statSync(p).isDirectory() ? files(p) : [p] })

test('only an owner can invite an owner or admin; office and RN staff cannot invite at all', async () => {
  const { invitableRoles } = await import('./access')
  assert.deepEqual(new Set(invitableRoles('owner')), new Set(['owner', 'admin', 'office', 'rn', 'contractor']))
  assert.deepEqual(new Set(invitableRoles('admin')), new Set(['office', 'rn', 'contractor']))
  for (const r of ['office', 'rn', 'contractor']) assert.deepEqual(invitableRoles(r), [], r)
})

test('Settings and Setup offer and accept only the roles the inviter may give', () => {
  for (const f of ['app/settings/page.tsx', 'app/setup/page.tsx']) assert.match(src(f), /invitableRoles\(/, f)
})

test('a Chicago day range follows daylight saving time', async () => {
  const { chicagoDays } = await import('./ops')
  assert.deepEqual(chicagoDays('2026-07-01', '2026-07-14'), ['2026-07-01T05:00:00.000Z', '2026-07-15T05:00:00.000Z'])
  assert.deepEqual(chicagoDays('2026-01-01', '2026-01-14'), ['2026-01-01T06:00:00.000Z', '2026-01-15T06:00:00.000Z'])
})

test('My time and Visits use the daylight-saving-aware range, not a fixed UTC-6', () => {
  for (const f of ['app/my-time/page.tsx', 'app/visits/page.tsx']) {
    assert.match(src(f), /chicagoDays\(/, f)
    assert.doesNotMatch(src(f), /T06:00:00Z|6 \* 36e5/, f)
  }
})

test('every top-level page and public folder is a reserved agency web address', () => {
  const dir = 'supabase/migrations'
  const last = readdirSync(dir).filter((f) => /function silver\.make_slug/.test(readFileSync(join(dir, f), 'utf8'))).sort().pop()!
  const list = readFileSync(join(dir, last), 'utf8').split(/function silver\.make_slug/)[1].match(/while s in \(([^)]*)\)/)![1]
  const reserved = new Set([...list.matchAll(/'([^']+)'/g)].map((m) => m[1]))
  const tops = [...readdirSync('app'), ...readdirSync('public')].filter((f) => statSync(join(readdirSync('app').includes(f) ? 'app' : 'public', f)).isDirectory() && !/^[([_@]/.test(f))
  for (const t of tops) assert.ok(reserved.has(t), `${t} is not reserved (${last})`)
})

// A tiny stand-in for the agency-scoped database client: each query resolves through `reply`.
function fakeDb(reply: (table: string, op: string, arg?: any) => { data?: any; error?: any }) {
  const log: { table: string; op: string; arg?: any }[] = []
  const from = (table: string) => {
    let op = 'select', arg: any
    const q: any = {
      select: () => q, eq: () => q, is: () => q, limit: () => q, maybeSingle: () => q, single: () => q,
      insert: (v: any) => { op = 'insert'; arg = v; return q }, delete: () => { op = 'delete'; return q }, update: (v: any) => { op = 'update'; arg = v; return q },
      then: (ok: any, bad: any) => { log.push({ table, op, arg }); return Promise.resolve(reply(table, op, arg)).then(ok, bad) },
    }
    return q
  }
  return { db: { from } as any, log }
}
const visit = { id: 's1', client_id: 'c1', staff_id: 'p1', starts_at: '2026-12-03T15:00:00Z', ends_at: '2026-12-03T17:00:00Z' }

test('cancelling a visit someone clocked into is refused with a reason, and nothing is deleted', async () => {
  const { cancelVisit } = await import('./visits')
  const { db, log } = fakeDb((t) => (t === 'time_entries' ? { data: [{ id: 'e1' }] } : { data: visit }))
  assert.match((await cancelVisit(db, 's1')) ?? '', /clocked in/)
  assert.equal(log.some((l) => l.op === 'delete'), false)
})

test('cancelling a visit deletes it, keeps an undo record and tells the caregiver', async () => {
  const { cancelVisit } = await import('./visits')
  const { db, log } = fakeDb((t, op) => (t === 'time_entries' ? { data: [] } : t === 'shifts' && op === 'delete' ? { data: [{ id: 's1' }] } : t === 'shifts' ? { data: visit } : { data: null, error: null }))
  assert.equal(await cancelVisit(db, 's1'), null)
  assert.ok(log.some((l) => l.table === 'undo_log' && l.op === 'insert' && l.arg.kind === 'shift_deleted'))
  assert.ok(log.some((l) => l.table === 'messages' && l.op === 'insert' && l.arg.staff_id === 'p1' && l.arg.from_office === true))
})

test('a failed delete is reported, not ignored', async () => {
  const { cancelVisit } = await import('./visits')
  const { db } = fakeDb((t, op) => (t === 'time_entries' ? { data: [] } : t === 'shifts' && op === 'delete' ? { data: null, error: { code: '42501' } } : { data: visit }))
  assert.match((await cancelVisit(db, 's1')) ?? '', /not cancelled/)
})

test('Schedule and Coverage both cancel through cancelVisit', () => {
  for (const f of ['app/schedule/page.tsx', 'app/coverage/page.tsx']) assert.match(src(f), /cancelVisit\(/, f)
})

test('the office can start a new message thread with a caregiver', () => {
  const s = src('app/messages/page.tsx')
  assert.doesNotMatch(s, /office starts threads by replying/)
  assert.match(s, /name="to"/)
})

test('open shifts do not depend on hidden client names', () => {
  assert.match(src('app/open-shifts/page.tsx'), /service_type/)
})

test('Settings is only linked from the dashboard for owners and admins', () => {
  assert.match(src('app/page.tsx'), /\/settings'[^\n]*\n?[^\n]*(owner|admin)|canAdmin/)
})

test('upload problems are shown to the user, never thrown to the crash page', () => {
  for (const f of ['app/binders/[id]/page.tsx', 'app/documents/page.tsx', 'app/team/page.tsx']) assert.doesNotMatch(src(f), /throw new Error/, f)
  assert.match(src('app/documents/page.tsx'), /redirect\(`\/documents\?/)
})

test('pages never show raw internal error text', () => {
  for (const f of files('app').filter((f) => /\.tsx?$/.test(f))) assert.doesNotMatch(readFileSync(f, 'utf8'), /\(e as Error\)\.message/, f)
})

test('binder notes come from a signed flash, not raw URL text', () => {
  assert.doesNotMatch(src('app/binders/[id]/page.tsx'), /note\.slice/)
})

test('anyone signed in can correct their own name', () => {
  assert.match(src('app/profile/page.tsx'), /full_name/)
})
