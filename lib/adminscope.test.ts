import test from 'node:test'
import assert from 'node:assert/strict'
import { readdirSync, readFileSync, statSync } from 'node:fs'
import { join } from 'node:path'

// BE-19: every raw service-role call (admin()) is reviewed. A new one fails here until someone reviews it and bumps the count.
// Reviewed 2026-11-29: each one is either (a) before any session exists (sign-up, cron, webhook, rate limit),
// (b) platform-admin only, (c) reads/writes its own user's row, or (d) filtered by the org taken from the session (org.id), never from the form.
// Reviewed 2026-11-30: app/start/page.tsx +1 = password-reset generateLink (type a: before any session, auth API only, no table access).
// Reviewed 2026-11-30 (auth audit): app/settings/page.tsx +2 = invite clash check (select id of staff by exact email in OTHER
// agencies, returns only yes/no) and resetMfa (auth admin API on a user id first confirmed to be in the admin's own agency via
// RLS + accessProblem). lib/authlog.ts 1 = reads the signed-in/attempted user's own staff row and writes audit_log with THAT
// row's org_id (type c). lib/signup.ts 2 = sign-up before any session (type a) and create_agency for the confirmed user only.
// Reviewed 2026-11-30 (e-signatures): lib/esign.ts 2 = signerByToken / copyByToken find a signer by the SHA-256 of their link
// token (no session exists; type a), then every further query uses adminFor(signer.org_id). Staff paths use adminFor(me.org_id).
// lib/esign.ts +1 = remindDue: the scheduled reminder job (cronOk, no session) lists sent documents of every agency; each
// reminder, link and event after that is written through adminFor(document.org_id).
// Backend audit 2026-11-30: lib/tenant.ts -1 = isTenant() removed (a service-role lookup nothing called).
// Automation per agency 2026-11-30: lib/agent.ts 1 = activeAgencies() (scheduled job, no session: lists active agencies and
// their last-run time; every job after it uses adminFor(org)). lib/errlog.ts 1 = platform_errors (a closed platform table, no
// agency). app/platform/page.tsx +1 = reading platform_errors (platform admins with MFA only).
const REVIEWED: Record<string, number> = {
  'app/api/org-review/route.ts': 1, 'app/api/stripe/webhook/route.ts': 1, 'app/documents/[id]/route.ts': 1,
  'app/layout.tsx': 2, 'app/platform/[id]/page.tsx': 2, 'app/platform/page.tsx': 3, 'app/settings/page.tsx': 3,
  'app/start/page.tsx': 4, 'app/workspace/approvals/page.tsx': 1, 'app/workspace/folders/[id]/page.tsx': 10,
  'app/workspace/folders/page.tsx': 2, 'lib/agent.ts': 1, 'lib/aikill.ts': 1, 'lib/authlog.ts': 1, 'lib/esign.ts': 3, 'lib/cron.ts': 1, 'lib/db.ts': 6, 'lib/errlog.ts': 1, 'lib/orgreview.ts': 1,
  'lib/signup.ts': 2, 'lib/throttle.ts': 1,
}

function files(dir: string): string[] {
  return readdirSync(dir).flatMap((f) => {
    const p = join(dir, f)
    if (f === 'node_modules' || f === '.next') return []
    return statSync(p).isDirectory() ? files(p) : /\.(ts|tsx)$/.test(f) && !/\.test\./.test(f) ? [p.replace(/\\/g, '/')] : [] // same keys on Windows and Linux
  })
}
const all = [...files('app'), ...files('lib'), ...files('components'), 'proxy.ts']

test('every raw admin() call site is in the reviewed list', () => {
  const found: Record<string, number> = {}
  for (const f of all) { const n = (readFileSync(f, 'utf8').match(/\badmin\(\)/g) ?? []).length; if (n) found[f] = n }
  assert.deepEqual(found, REVIEWED)
})

test('a raw admin() update/delete on an agency table is filtered by org_id', () => {
  const bad: string[] = []
  for (const f of Object.keys(REVIEWED)) {
    const lines = readFileSync(f, 'utf8').split('\n')
    lines.forEach((l, i) => {
      const m = l.match(/admin\(\)\.from\('(\w+)'\)/)
      if (!m || ['orgs', 'platform_admins', 'sched_secret'].includes(m[1])) return
      const chain = lines.slice(i, i + 3).join(' ')
      if (/\.(update|delete)\(/.test(chain) && !/\.eq\('org_id'/.test(chain)) bad.push(`${f}:${i + 1} ${m[1]}`)
    })
  }
  assert.deepEqual(bad, [])
})
