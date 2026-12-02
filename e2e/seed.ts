// Seeds a LOCAL Supabase (supabase start) with one synthetic agency and one account per role, for the browser tests.
// Refuses production: runs on a local Supabase, or on a hosted test project named in E2E_ALLOW_PROJECT (lib/e2eguard.ts). Passwords and authenticator secrets are random per run and stored only
// in e2e/.state.json (git-ignored). All names are invented; no real people, clients or health data.
//   E2E_SUPABASE_URL=http://127.0.0.1:54321 E2E_SERVICE_ROLE_KEY=... E2E_ANON_KEY=... npx tsx e2e/seed.ts
import { createClient } from '@supabase/supabase-js'
import { randomBytes } from 'node:crypto'
import { writeFileSync } from 'node:fs'
import { totp } from './totp'
import { seedTarget } from '../lib/e2eguard'

const URL = process.env.E2E_SUPABASE_URL ?? '', SRV = process.env.E2E_SERVICE_ROLE_KEY ?? '', ANON = process.env.E2E_ANON_KEY ?? ''
seedTarget(URL, process.env.E2E_ALLOW_PROJECT, process.env.E2E_PROD_SUPABASE_URL) // local, or a named hosted TEST project; never production (lib/e2eguard.ts)
if (!SRV || !ANON) throw new Error('E2E_SERVICE_ROLE_KEY and E2E_ANON_KEY are required')

const svc = createClient(URL, SRV, { auth: { persistSession: false } })
const silver = createClient(URL, SRV, { db: { schema: 'silver' }, auth: { persistSession: false } })
const must = (r: { data: any; error: any }, what: string): any => { if (r.error) throw new Error(`${what}: ${r.error.message}`); return r.data }

export type Account = { role: string; email: string; password: string; id: string; totp?: string }
const ROLES = ['owner', 'admin', 'office', 'rn', 'contractor'] as const
const NAMES: Record<string, string> = { admin: 'Avery Admin (test)', office: 'Olive Office (test)', rn: 'Riley Nurse RN (test)', contractor: 'Casey Caregiver (test)' }
const pw = () => randomBytes(18).toString('base64url')

async function user(email: string, password: string) {
  const r = await svc.auth.admin.createUser({ email, password, email_confirm: true })
  return must(r, `create ${email}`).user!.id
}
// Enrol a TOTP factor the same way the app's MFA page does, and return its secret for the tests.
async function enrolTotp(email: string, password: string) {
  const c = createClient(URL, ANON, { auth: { persistSession: false } })
  must(await c.auth.signInWithPassword({ email, password }), `sign in ${email}`)
  const f = must(await c.auth.mfa.enroll({ factorType: 'totp', friendlyName: 'e2e' }), 'enroll')
  must(await c.auth.mfa.challengeAndVerify({ factorId: f.id, code: totp(f.totp.secret) }), 'verify')
  return f.totp.secret
}

async function main() {
  const accounts: Account[] = []
  // Owner: created through the app's own agency function, then marked paid (no Stripe locally).
  const owner = { role: 'owner', email: 'owner@e2e.test', password: pw() }
  const ownerId = await user(owner.email, owner.password)
  const slug = must(await silver.rpc('create_agency', { uid: ownerId, nm: 'Synthetic Test Agency', em: owner.email }), 'create_agency') as string
  const org = must(await silver.from('orgs').update({ status: 'active' }).eq('owner_id', ownerId).select('id').single(), 'activate org') as { id: string }
  accounts.push({ ...owner, id: ownerId })

  // Other roles: invited first, so the database's own new-user trigger turns each login into a staff record.
  for (const role of ROLES.filter((r) => r !== 'owner')) {
    const a = { role, email: `${role}@e2e.test`, password: pw() }
    must(await silver.from('invites').insert({ email: a.email, full_name: NAMES[role], role, org_id: org.id }), `invite ${role}`)
    const id = await user(a.email, a.password)
    must(await silver.from('staff').select('id').eq('id', id).single(), `staff row for ${role} (invite trigger)`)
    accounts.push({ ...a, id })
  }
  // A deactivated contractor, to prove a switched-off account is refused.
  const gone = { role: 'deactivated', email: 'former@e2e.test', password: pw() }
  must(await silver.from('invites').insert({ email: gone.email, full_name: 'Former Worker (test)', role: 'contractor', org_id: org.id }), 'invite former')
  const goneId = await user(gone.email, gone.password)
  must(await silver.from('staff').update({ active: false }).eq('id', goneId), 'deactivate')
  accounts.push({ ...gone, id: goneId })

  // Platform administrator (ZovaVera's own staff, no agency).
  const pa = { role: 'platform', email: 'platform@e2e.test', password: pw() }
  const paId = await user(pa.email, pa.password)
  must(await silver.from('platform_admins').insert({ user_id: paId }), 'platform admin')
  accounts.push({ ...pa, id: paId })

  // Two-step sign-in for every role that requires it (owner, admin, office, rn by default) and the platform admin.
  for (const a of accounts) if (['owner', 'admin', 'office', 'rn', 'platform'].includes(a.role)) a.totp = await enrolTotp(a.email, a.password)

  // A little synthetic operating data so pages render real rows, not only empty states.
  const clients = must(await silver.from('clients').insert([
    { full_name: 'Test Client Alpha', org_id: org.id }, { full_name: 'Test Client Beta', org_id: org.id },
  ]).select('id'), 'clients') as { id: string }[]
  const cg = accounts.find((a) => a.role === 'contractor')!
  const at = (h: number) => new Date(Date.now() + h * 36e5).toISOString()
  must(await silver.from('shifts').insert([
    { org_id: org.id, client_id: clients[0].id, staff_id: cg.id, starts_at: at(2), ends_at: at(4) },
    { org_id: org.id, client_id: clients[1].id, staff_id: null, starts_at: at(26), ends_at: at(28) },
  ]), 'shifts')

  writeFileSync(new globalThis.URL('./.state.json', import.meta.url), JSON.stringify({ url: URL, org: org.id, slug, accounts }, null, 2))
  console.log(`seeded agency "${slug}" with ${accounts.length} accounts: ${accounts.map((a) => a.role).join(', ')}`)
}
main().catch((e) => { console.error(String(e?.message ?? e)); process.exit(1) })
