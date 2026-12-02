import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'

// Automation per agency + platform error log (2026-11-30). Helpers take the agency they work on; nothing defaults to ICC.
process.env.NEXT_PUBLIC_SUPABASE_URL ??= 'http://127.0.0.1:1'
process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY ??= 'x'
process.env.SUPABASE_SERVICE_ROLE_KEY ??= 'x'
const src = (f: string) => readFileSync(f, 'utf8')
const ICC = '11111111-1111-4111-8111-111111111111', OTHER = 'aaaaaaaa-0000-4000-8000-000000000001'

// Stand-in client: records tables, answers every query with no rows (and "ok" for writes).
function fake() {
  const tables: string[] = []
  const chain: any = new Proxy(() => chain, { get: (_t, p) => (p === 'then' ? (ok: (v: unknown) => void) => ok({ data: null, error: null, count: 0 }) : () => chain) })
  return { a: { from: (t: string) => { tables.push(t); return chain }, rpc: () => chain, storage: { from: () => chain } } as any, tables }
}
// The body of one exported function in a file.
const body = (file: string, fn: string) => { const s = src(file), i = s.indexOf(`function ${fn}(`); assert.ok(i >= 0, `${fn} in ${file}`); const ends = ['\nexport ', '\nasync function ', '\nfunction ', '\nconst '].map((m) => s.indexOf(m, i + 10)).filter((x) => x > 0); return s.slice(i, ends.length ? Math.min(...ends) : undefined) }

test('B7: server errors go to a platform log and the platform operator, never under ICC', () => {
  const e = src('lib/errlog.ts')
  assert.match(e, /from\('platform_errors'\)/)
  assert.doesNotMatch(e, /icc\(\)|ownerEmail|app_errors/)
  assert.match(e, /PLATFORM_ERROR_EMAIL/)
  assert.match(src('app/platform/page.tsx'), /platform_errors/) // platform admins (MFA) can read them
})

test('the AI agent, audit, alert and digest work on the agency they are given', () => {
  for (const fn of ['runAgent', 'runFullAudit', 'alertIfNeeded', 'agentDigest', 'sendDigest', 'execute']) assert.doesNotMatch(body('lib/agent.ts', fn), /icc\(\)/, fn)
  assert.doesNotMatch(src('lib/agent.ts'), /a: ReturnType<typeof admin> = icc\(\)/) // no hidden default
})

test('the agent runs end to end on a stand-in agency without touching any other', async () => {
  const { runAgent } = await import('./agent')
  const f = fake()
  assert.equal(typeof (await runAgent(f.a)), 'number')
  for (const t of ['shifts', 'staff', 'requirements', 'time_entries', 'agent_autonomy']) assert.ok(f.tables.includes(t), t)
})

test('the owner email never falls back to ICC\'s address for another agency', async () => {
  const { ownerEmail } = await import('./brand')
  process.env.OWNER_EMAIL = 'icc-owner@example.test'
  assert.equal(await ownerEmail(fake().a, OTHER), undefined)
  assert.equal(await ownerEmail(fake().a, ICC), 'icc-owner@example.test')
  delete process.env.OWNER_EMAIL
})

test('dashboard briefing per agency: Outlook and phone/email delivery stay with ICC', async () => {
  const b = body('lib/briefing.ts', 'runBriefing')
  assert.doesNotMatch(b, /icc\(\)/)
  assert.match(b, /org === ICC_ORG && env\.MS_CLIENT_ID/) // ICC's mailbox only
  assert.match(b, /if \(!send \|\| org !== ICC_ORG\) return body/) // ICC's phone/mailbox only
})

test('visit-reminder texts run per agency (opted-in staff of that agency)', () => {
  assert.doesNotMatch(body('lib/alerts.ts', 'runReminders'), /icc\(\)/)
})

test('the 15-minute job serves every active agency, least recently run first, within its time limit', () => {
  const r = src('app/api/agent/route.ts')
  assert.match(r, /activeAgencies\(\)/)
  assert.match(r, /eachOrg\(/)
  assert.match(r, /stopAt/)
})

test('a run stops starting new agencies once its time budget is spent', async () => {
  const { eachOrg } = await import('./each')
  const ran: string[] = []
  const r = await eachOrg(['a', 'b', 'c'], async (id) => { ran.push(id); await new Promise((ok) => setTimeout(ok, 50)); return 1 }, 1000, { stopAt: Date.now() + 80 }) // a at 0, b at ~50-65, c after 80
  assert.deepEqual(ran, ['a', 'b'])
  assert.deepEqual(r.skipped, ['c'])
})

test('agency owners can run checks, the briefing and the digest; only the phone call and PDF self-test stay ICC', () => {
  const home = src('app/page.tsx'), agent = src('app/agent/page.tsx'), cmd = src('lib/commander.ts')
  assert.match(body('app/page.tsx', 'briefNow'), /myOrg\(\)/); assert.doesNotMatch(body('app/page.tsx', 'briefNow'), /iccOnly/)
  assert.doesNotMatch(body('app/page.tsx', 'auditNow'), /iccOnly/)
  assert.match(body('app/page.tsx', 'callNow'), /iccOnly/) // phone = ICC's number
  assert.doesNotMatch(agent.slice(agent.indexOf('async function run('), agent.indexOf('async function selfTest(')), /iccGuard/)
  assert.match(agent.slice(agent.indexOf('async function selfTest('), agent.indexOf('async function digestNow(')), /iccGuard/)
  assert.doesNotMatch(cmd, /act\.t === 'run_checks'\) && !\(await iccOnly\(\)\)/)
  void home
})

// P2. runCommand is a server action anyone signed in can call. It must refuse non-managers before it records a
// "done" command in agent_proposals, or a contractor could put made-up entries in the owner's feed.
test('P2: runCommand checks the manager role before it records anything', () => {
  const run = body('lib/commander.ts', 'runCommand')
  const check = run.indexOf('isManager('), write = run.indexOf("from('agent_proposals')")
  assert.ok(write > 0, 'runCommand records the command')
  assert.ok(check > 0 && check < write, 'the role is checked before the record is written')
})
