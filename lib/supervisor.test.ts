import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync, readdirSync } from 'node:fs'

// AI supervisor (2026-11-30). Owner's decisions: numbers-only AI, three tiers, reports to the owner and admins.
process.env.NEXT_PUBLIC_SUPABASE_URL ??= 'http://127.0.0.1:1'
process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY ??= 'x'
process.env.SUPABASE_SERVICE_ROLE_KEY ??= 'x'
const S = () => import('./supervisor')
const X = 'aaaaaaaa-0000-4000-8000-00000000000x', Y = 'bbbbbbbb-0000-4000-8000-00000000000y'
const NOON = Date.parse('2026-11-30T18:00:00Z') // 12:00 in Chicago
const at = (minAgo: number, base = NOON) => new Date(base - minAgo * 60e3).toISOString()

test('activity is counted from the audit log; the supervisor\'s own bookkeeping is not activity', async () => {
  const { summarize } = await S()
  const rows = [
    { at: at(5), actor: X, action: 'insert', table_name: 'shifts' }, { at: at(6), actor: X, action: 'update', table_name: 'time_entries' },
    { at: at(7), actor: Y, action: 'delete', table_name: 'clients' }, { at: at(8), actor: null, action: 'update', table_name: 'shifts' },
    { at: at(9), actor: X, action: 'sign_in', table_name: 'auth' }, { at: at(9), actor: null, action: 'sign_in_failed', table_name: 'auth' },
    { at: at(9), actor: null, action: 'insert', table_name: 'ai_notes' }, { at: at(9), actor: null, action: 'update', table_name: 'settings' },
    { at: at(9), actor: X, action: 'read', table_name: 'clients' },
  ]
  const a = summarize(rows, at(60), at(0))
  assert.equal(a.changes, 4); assert.equal(a.people, 2); assert.equal(a.signIns, 1); assert.equal(a.failedSignIns, 1); assert.equal(a.timeEdits, 1)
  assert.deepEqual(a.byTable.shifts, { insert: 1, update: 1, delete: 0 }); assert.deepEqual(a.deletesByActor, { [Y]: 1 })
  assert.equal(a.byTable.ai_notes, undefined); assert.equal(a.byTable.settings, undefined)
  assert.equal(summarize([{ at: '2026-11-30T08:30:00Z', actor: X, action: 'update', table_name: 'clients' }], '', '').offHours, 1) // 2:30 am in Chicago
})

test('incidents follow fixed rules, once a day each, and say what to do', async () => {
  const { summarize, findIncidents, LIMITS } = await S()
  const quiet = summarize([], '', '')
  assert.deepEqual(findIncidents(quiet, { failed24h: LIMITS.failedActions - 1, stalePending: LIMITS.stale - 1, day: 'd' }), [])
  const dels = Array.from({ length: LIMITS.deletes }, () => ({ at: at(1), actor: X, action: 'delete', table_name: 'shifts' }))
  const fails = Array.from({ length: LIMITS.failedSignIns }, () => ({ at: at(1), actor: null, action: 'sign_in_failed', table_name: 'auth' }))
  const found = findIncidents(summarize([...dels, ...fails, { at: at(1), actor: X, action: 'mfa_reset', table_name: 'auth' }], '', ''), { failed24h: 3, stalePending: 5, day: '2026-11-30' })
  assert.deepEqual(found.map((i) => i.dedupe).sort(), [`del:${X}:2026-11-30`, 'failed:2026-11-30', 'mfa:2026-11-30', 'signin:2026-11-30', 'stale:2026-11-30'])
  assert.equal(found.find((i) => i.dedupe.startsWith('del:'))?.actor, X)
  assert.equal(found.find((i) => i.dedupe.startsWith('del:'))?.severity, 'high')
  assert.deepEqual(found.filter((i) => i.condition).map((i) => i.dedupe.split(':')[0]).sort(), ['failed', 'stale']) // these close on their own when cleared
  for (const i of found) { assert.ok(i.body.length > 40); assert.doesNotMatch(i.body, new RegExp(X)) } // the person is linked by id, never written into the text
})

test('the AI sees numbers only: anything else in the metrics cannot reach the prompt', async () => {
  const { dailyPrompt } = await S()
  const m: any = { changes: 3, people: 'Dolores Martinez', signIns: 'a@b.test', failedSignIns: NaN, openIncidents: 1, highIncidents: 0, autoDone: 2, waiting: 1, failed: 0, visitsAdded: X, logsWritten: 1, clockChanges: 0 }
  const p = dailyPrompt(m)
  assert.doesNotMatch(p, /Dolores|@|aaaaaaaa/)
  const facts = p.split('Facts')[1].split('Say what')[0]
  assert.doesNotMatch(facts.replace(/[a-z ,;:\-()'—/\n]/gi, ''), /[^0-9]/) // every value is a number
})

test('AI text is kept only if it is plain prose; otherwise the built-in note is used', async () => {
  const { cleanAi, dailyText } = await S()
  assert.equal(cleanAi('short'), null)
  assert.equal(cleanAi('A calm day overall. Visit https://evil.example to see more about what happened.'), null)
  assert.equal(cleanAi('A calm day overall. Email someone@example.test about the two waiting decisions.'), null)
  assert.equal(cleanAi(`A calm day overall. Record ${X} changed twice and should be checked.`), null)
  assert.equal(cleanAi('**A calm day.** Two decisions wait for you; approve them first thing tomorrow.'), 'A calm day. Two decisions wait for you; approve them first thing tomorrow.')
  assert.match(dailyText({ changes: 9, people: 2, signIns: 3, failedSignIns: 0, openIncidents: 1, highIncidents: 1, autoDone: 4, waiting: 2, failed: 0, visitsAdded: 1, logsWritten: 2, clockChanges: 0 }), /1 urgent incident needs you first/)
})

test('tiers: reminders at once, visit cover after an undo window, money/time/email/access never on its own', async () => {
  const { TIER1, TIER2, HUMAN_ONLY, windowMs, runsAt } = await S()
  const { AUTO_OK } = await import('./agent')
  for (const k of ['fix_clockout', 'send_email']) { assert.ok(!TIER1.includes(k) && !TIER2.includes(k), k); assert.ok(HUMAN_ONLY.includes(k)) }
  for (const k of [...TIER1, ...TIER2]) assert.ok(AUTO_OK.includes(k), `${k} must be an action the agent knows how to re-check and run`)
  assert.equal(windowMs(undefined, NOON), 60 * 60e3)
  assert.equal(windowMs(at(-5 * 60), NOON), 60 * 60e3) // visit in 5 hours: an hour to undo
  assert.equal(windowMs(at(-90), NOON), 15 * 60e3) // visit in 90 minutes: cannot wait an hour
  assert.equal(runsAt(at(10), at(-5 * 60), NOON), NOON + 50 * 60e3)
})

// Stand-in database for one agency: answers by table, records every write.
function fake(rows: Record<string, any[]>, settings: Record<string, string>) {
  const writes: { t: string; op: string; v: any; eqs: Record<string, string> }[] = []
  const from = (t: string) => {
    const st: any = { op: 'select', eqs: {}, ins: {} }
    const chain: any = new Proxy({}, { get: (_x, p: string) => {
      if (p === 'then') return (ok: (v: unknown) => void) => {
        let data: any = st.op === 'select' ? (rows[t] ?? []).filter((r) => Object.entries(st.eqs).every(([k, v]) => !(k in r) || r[k] === v) && Object.entries(st.ins).every(([k, v]) => !(k in r) || (v as unknown[]).includes(r[k]))) : null
        if (t === 'settings') data = st.eqs.key in settings ? { value: settings[st.eqs.key] } : null
        else if (st.single && Array.isArray(data)) data = data[0] ?? null
        ok({ data, error: null, count: Array.isArray(data) ? data.length : 0 })
      }
      if (['insert', 'update', 'upsert', 'delete'].includes(p)) return (v: any) => { st.op = p; writes.push({ t, op: p, v, eqs: st.eqs }); return chain }
      if (p === 'eq') return (k: string, v: string) => { st.eqs[k] = v; return chain }
      if (p === 'in') return (k: string, v: unknown[]) => { st.ins[k] = v; return chain }
      if (p === 'maybeSingle' || p === 'single') return () => { st.single = true; return chain }
      return () => chain
    } })
    return chain
  }
  return { a: { from, rpc: () => from('rpc'), storage: { from: () => from('storage') } } as any, writes }
}

test('switched off, the supervisor does nothing at all', async () => {
  const { supervise } = await S()
  const f = fake({ audit_log: [{ at: at(1), actor: X, action: 'delete', table_name: 'shifts' }] }, {})
  assert.equal(await supervise(f.a, 'org', { now: NOON }), 'supervisor off')
  assert.deepEqual(f.writes, [])
})

test('switched on: incidents and the hourly note are written; with the kill switch on (or unknown) no action runs', async () => {
  const { supervise } = await S()
  const dels = Array.from({ length: 25 }, (_, i) => ({ at: at(i + 1), actor: X, action: 'delete', table_name: 'shifts' }))
  const f = fake({ audit_log: dels, agent_proposals: [{ id: 'p1', at: at(120), kind: 'remind_note', payload: { staff_id: Y } }] }, { supervisor: 'on' })
  const out = await supervise(f.a, 'org', { now: NOON }) // the stand-in has no platform flags, so the kill switch reads as ON
  const notes = f.writes.filter((w) => w.t === 'ai_notes' && w.op === 'upsert').flatMap((w) => [].concat(w.v))
  assert.ok(notes.some((n: any) => n.dedupe === `del:${X}:2026-11-30` && n.severity === 'high' && n.actor === X && n.status === 'open'))
  assert.ok(notes.some((n: any) => n.kind === 'activity' && /25 changes by 1 person/.test(n.body)))
  assert.ok(f.writes.some((w) => w.t === 'settings' && w.v.key === 'supervisor_seen'))
  assert.ok(!f.writes.some((w) => w.t === 'agent_proposals'), 'no action may run while the kill switch is on')
  assert.match(out, /^Supervisor: 1 finding/)
})

test('privacy in the code: the audit log is read without record contents, and only the supervisor uses the numbers-only AI path', () => {
  const s = readFileSync('lib/supervisor.ts', 'utf8')
  for (const m of s.matchAll(/from\('audit_log'\)\.select\('([^']+)'\)/g)) assert.equal(m[1], 'at,actor,action,table_name')
  const users = readdirSync('lib').concat(readdirSync('app', { recursive: true }) as string[]).filter((f) => /\.tsx?$/.test(f) && !/test/.test(f))
    .filter((f) => { try { return /deidentified: true/.test(readFileSync(f.includes('/') || f.includes('\\') ? `app/${f}` : `lib/${f}`, 'utf8')) } catch { return false } })
  assert.deepEqual(users, ['supervisor.ts'])
})

test('switched on: reminders run at once, a visit cover waits for its undo window, anything else waits for a person', async () => {
  const { supervise } = await S()
  const props = [
    { id: 'remind', at: at(5), kind: 'remind_note', payload: { staff_id: Y } },
    { id: 'cover-new', at: at(10), kind: 'reassign_shift', payload: { shift_id: 's-later', staff_id: Y } }, // visit in 5 h: waits an hour
    { id: 'cover-old', at: at(70), kind: 'reassign_shift', payload: { shift_id: 's-later', staff_id: Y } }, // window passed
    { id: 'cover-soon', at: at(20), kind: 'reassign_shift', payload: { shift_id: 's-soon', staff_id: Y } }, // visit in 90 min: 15-minute window passed
    { id: 'no-pick', at: at(300), kind: 'reassign_shift', payload: { shift_id: 's-later' } }, // nobody free: stays with a person
  ]
  const f = fake({ agent_proposals: props, shifts: [{ id: 's-later', starts_at: at(-300) }, { id: 's-soon', starts_at: at(-90) }] }, { supervisor: 'on', supervisor_seen: at(10) })
  await supervise(f.a, 'org', { now: NOON, killed: false })
  // The stand-in lists every proposal for both tier queries, so only the claim attempts (pending -> approved) tell what ran.
  const claimed = f.writes.filter((w) => w.t === 'agent_proposals' && w.op === 'update' && w.v.status === 'approved').map((w) => w.eqs.id)
  assert.ok(claimed.includes('remind'), 'tier 1 runs at once')
  assert.ok(claimed.includes('cover-old') && claimed.includes('cover-soon'))
  assert.ok(!claimed.includes('cover-new') && !claimed.includes('no-pick'))
  assert.ok(f.writes.every((w) => w.v?.result !== 'Running…' || String(w.eqs.id) !== 'no-pick'))
})

test('wired in: the 15-minute job runs it per agency; only the owner or an admin can switch it, review or summarize', () => {
  assert.match(readFileSync('app/api/agent/route.ts', 'utf8'), /step\(`supervisor \$\{org\}`, \(\) => supervise\(a, org\)\)/)
  const p = readFileSync('app/agent/page.tsx', 'utf8')
  for (const fn of ['setSupervisor', 'reviewed', 'summarizeNow']) {
    const body = p.slice(p.indexOf(`async function ${fn}(`), p.indexOf('\n}\n', p.indexOf(`async function ${fn}(`)))
    assert.match(body, /'use server'\s+(const m = )?await guard\(\)/, fn)
    assert.match(body, /await mine\(\)/, fn) // the signed-in person's own agency, never one from the form
  }
  assert.match(readFileSync('lib/agent.ts', 'utf8'), /Open supervisor incidents/) // the daily digest lists them
})
