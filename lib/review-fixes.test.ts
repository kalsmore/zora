// Findings from the code review of the audit-fix branches. Each test failed before its fix.
import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'

const src = (p: string) => readFileSync(join(process.cwd(), p), 'utf8')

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
const visit = (starts_at: string) => ({ id: 's1', client_id: 'c1', staff_id: 'p1', starts_at, ends_at: starts_at.replace('T15', 'T17') })
const future = new Date(Date.now() + 3 * 864e5).toISOString().slice(0, 10) + 'T15:00:00.000Z'

// 1
test('the undo record is saved before the visit is deleted; if it cannot be saved, nothing is deleted', async () => {
  const { cancelVisit } = await import('./visits')
  const { db, log } = fakeDb((t, op) => (t === 'time_entries' ? { data: [] } : t === 'undo_log' ? { error: { code: 'x' } } : op === 'delete' ? { data: [{ id: 's1' }] } : { data: visit(future) }))
  assert.match((await cancelVisit(db, 's1')) ?? '', /not cancelled/)
  assert.equal(log.some((l) => l.op === 'delete'), false)
  const ok = fakeDb((t, op) => (t === 'time_entries' ? { data: [] } : t === 'shifts' && op === 'delete' ? { data: [{ id: 's1' }] } : t === 'shifts' ? { data: visit(future) } : { error: null }))
  assert.equal(await cancelVisit(ok.db, 's1'), null)
  const at = (tbl: string, op: string) => ok.log.findIndex((l) => l.table === tbl && l.op === op)
  assert.ok(at('undo_log', 'insert') < at('shifts', 'delete'))
})

// 2
test('undoing a cancelled visit tells the caregiver it is back', () => {
  const s = src('app/coverage/page.tsx')
  const branch = s.slice(s.indexOf("if (u!.kind === 'shift_deleted')"), s.indexOf('} else {', s.indexOf("if (u!.kind === 'shift_deleted')")))
  assert.match(branch, /notifyAssigned\(/)
})

// 3 and 7
test('an item counts as signed for its current cycle, judged on the Chicago date', async () => {
  const { signedOff } = await import('./readiness')
  assert.equal(signedOff({ completed_on: '2026-12-20', due_on: '2026-12-14' }, '2026-12-22'), true) // one-off item signed late
  assert.equal(signedOff({ completed_on: '2025-01-10', due_on: '2026-01-10' }, '2026-02-01'), false) // yearly item, new cycle not signed
  assert.equal(signedOff({ completed_on: null, due_on: '2026-12-14' }, '2026-12-01'), false)
  assert.equal(signedOff({ completed_on: '2026-12-01', due_on: null }, '2026-12-22'), true)
  const f = src('app/field/page.tsx')
  assert.match(f, /signedOff\(/)
  assert.doesNotMatch(f, /now\.slice\(0, 10\)/)
})

// 4
test('Read & sign checks that the signature was really saved', () => {
  const f = src('app/field/page.tsx')
  assert.match(f, /const \{ error \} = await sb\.rpc\('sign_requirement'/)
  assert.match(f, /select\('completed_on/)
})

// 5
test('the office is only told the caregiver was told when the message was saved', async () => {
  const { cancelVisit } = await import('./visits')
  const out: { told?: boolean } = {}
  const bad = fakeDb((t, op) => (t === 'time_entries' ? { data: [] } : t === 'messages' ? { error: { code: 'x' } } : t === 'shifts' && op === 'delete' ? { data: [{ id: 's1' }] } : t === 'shifts' ? { data: visit(future) } : { error: null }))
  assert.equal(await cancelVisit(bad.db, 's1', out), null)
  assert.equal(out.told, false)
  for (const f of ['app/schedule/page.tsx', 'app/coverage/page.tsx']) assert.match(src(f), /told/, f)
})

test('a visit in the past is not cancelled with "you do not need to go"', async () => {
  const { cancelVisit } = await import('./visits')
  const { db, log } = fakeDb((t, op) => (t === 'time_entries' ? { data: [] } : t === 'shifts' && op === 'delete' ? { data: [{ id: 's1' }] } : t === 'shifts' ? { data: visit('2020-03-02T15:00:00.000Z') } : { error: null }))
  await cancelVisit(db, 's1')
  const msg = log.find((l) => l.table === 'messages')
  assert.ok(msg)
  assert.doesNotMatch(msg!.arg.body, /do not need to go/)
})

// 6
test('a binder file whose record was not saved is removed from storage', () => {
  assert.match(src('app/binders/[id]/page.tsx'), /storage\.from\('evidence'\)\.remove\(/)
})
