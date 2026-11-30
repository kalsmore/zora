import { createServerClient } from '@supabase/ssr'
import { createClient, type SupabaseClient } from '@supabase/supabase-js'
import { cookies } from 'next/headers'
import { redirect } from 'next/navigation'
import { mfaGate, staffMfa, mfaRoles } from './platform-mfa'
import { docStatus, status, worst, type Color } from './readiness'

const URL = process.env.NEXT_PUBLIC_SUPABASE_URL!
const KEY = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!

export async function db() {
  const c = await cookies()
  return createServerClient(URL, KEY, {
    db: { schema: 'silver' },
    cookies: {
      getAll: () => c.getAll(),
      // httpOnly: no page script can read the session (nothing in the browser uses Supabase directly).
      setAll: (list) => { try { list.forEach(({ name, value, options }) => c.set(name, value, { ...options, httpOnly: true })) } catch {} },
    },
  })
}

// Server-only (cron). Never import from a client component.
export const admin = () => createClient(URL, process.env.SUPABASE_SERVICE_ROLE_KEY!, { db: { schema: 'silver' }, auth: { persistSession: false } })

// Matches no agency: a user with no staff row sees nothing instead of falling into ICC.
export const NO_ORG = '00000000-0000-0000-0000-000000000000'
export const ICC_ORG = '11111111-1111-4111-8111-111111111111'

// Service-role client that can only see and write one agency's rows (RLS is bypassed, so the wall is enforced here).
const SHARED = new Set(['orgs', 'org_members', 'sched_secret'])
export function adminFor(org: string) {
  const c = admin(), from = c.from.bind(c), tag = (v: any) => (Array.isArray(v) ? v.map((r) => ({ ...r, org_id: org })) : { ...v, org_id: org })
  return new Proxy(c, {
    get: (t, p) => p !== 'from' ? (t as any)[p] : (tbl: string) => {
      const q: any = from(tbl)
      if (SHARED.has(tbl) || tbl.startsWith('org_')) return q
      return {
        select: (...a: any[]) => q.select(...a).eq('org_id', org),
        update: (v: any, ...a: any[]) => q.update(v, ...a).eq('org_id', org),
        delete: (...a: any[]) => q.delete(...a).eq('org_id', org),
        insert: (v: any, ...a: any[]) => q.insert(tag(v), ...a),
        upsert: (v: any, ...a: any[]) => q.upsert(tag(v), ...a),
      }
    },
  }) as typeof c
}
// Service-role client scoped to the signed-in user's agency.
export async function mine() {
  return adminFor(await myOrg())
}
// The signed-in user's agency id.
export async function myOrg() { const { data: { user } } = await (await db()).auth.getUser(); const { data } = user ? await admin().from('staff').select('org_id').eq('id', user.id).maybeSingle() : { data: null }; return (data?.org_id ?? NO_ORG) as string }
// Tools that run ICC's own automation (full audit, phone briefing, alert emails) stay closed to other agencies.
export async function iccOnly() { return (await myOrg()) === ICC_ORG }
// Background jobs run for ICC only until each agency gets its own automation.
export const icc = () => adminFor(ICC_ORG)

// ZovaVera's own staff: a login that belongs to no agency and can see all of them.
// Every platform page needs the live admin row AND a second step (authenticator code), so a stolen password alone is not enough.
export async function platformAdmin(opts: { allowAal1?: boolean } = {}) {
  const sb = await db()
  const { data: { user } } = await sb.auth.getUser()
  if (!user) redirect('/start?mode=signin')
  const { data } = await admin().from('platform_admins').select('user_id').eq('user_id', user.id).maybeSingle()
  const { data: aal } = await sb.auth.mfa.getAuthenticatorAssuranceLevel()
  const gate = mfaGate(!!data, aal?.currentLevel ?? null, aal?.nextLevel ?? null)
  if (gate === 'deny') redirect('/')
  if (gate === 'mfa' && !opts.allowAal1) redirect('/auth/mfa?next=/platform')
  return user
}

export type Me = { id: string; full_name: string; role: 'owner' | 'admin' | 'office' | 'rn' | 'contractor'; org_id: string }

export async function me(): Promise<{ sb: SupabaseClient<any, any, any>; me: Me }> {
  const sb = await db()
  const { data: { user } } = await sb.auth.getUser()
  if (!user) redirect('/start?mode=signin')
  const get = () => sb.from('staff').select('id,full_name,role,org_id').eq('id', user.id).eq('active', true).maybeSingle()
  let { data } = await get()
  if (!data) { await sb.rpc('claim_invite'); ({ data } = await get()) }
  if (!data) {
    const { data: pa } = await admin().from('platform_admins').select('user_id').eq('user_id', user.id).maybeSingle()
    if (pa) redirect('/platform')
    const { data: t } = await admin().from('org_members').select('org_id').eq('user_id', user.id).limit(1).maybeSingle()
    redirect(t ? '/workspace' : '/no-access') // self-serve agencies have their own side
  }
  const m = data as Me
  if (m.org_id !== ICC_ORG) {
    const { data: o } = await admin().from('orgs').select('status').eq('id', m.org_id).maybeSingle()
    if (o?.status !== 'active') redirect('/workspace/subscribe')
  }
  // Second step: read from the session token itself (no extra network call).
  const { data: aal } = await sb.auth.mfa.getAuthenticatorAssuranceLevel()
  if (staffMfa(m.role, aal?.currentLevel ?? null, aal?.nextLevel ?? null, mfaRoles()) === 'mfa') redirect('/auth/mfa')
  return { sb, me: m }
}

// One-to-one embeds come back as an object (or null), one-to-many as an array.
export const one = <T,>(x: T | T[] | null | undefined): T | undefined => (Array.isArray(x) ? x[0] : x ?? undefined)

export const isManager = (m: Me) => m.role !== 'contractor'

export type Item = { color: Color; text: string; href: string; sub?: string; label?: string }

// Per client: latest RN visit's next due date. No visit on file = missing.
export function rnDue(clientIds: string[], visits: { client_id: string; next_due_on: string | null; visit_on: string }[]) {
  return clientIds.map((id) => {
    const last = visits.find((v) => v.client_id === id) // visits sorted newest first
    return { client_id: id, last, ...status({ completed_on: last?.visit_on ?? null, due_on: last?.next_due_on ?? null }) }
  })
}

// Company health. Text is PHI-free on purpose: it feeds email and the phone call.
export async function snapshot(sb: SupabaseClient<any, any, any>) {
  const now = Date.now()
  const iso = (ms: number) => new Date(ms).toISOString()
  const [binders, open, ended, unreviewed, shifts, reviews, tlogs, rnv] = await Promise.all([
    sb.from('binders').select('id,number,title,requirements(id,title,label,due_on,evidence_path)').order('number'),
    sb.from('time_entries').select('id,staff(full_name)').is('clock_out', null).lt('clock_in', iso(now - 12 * 36e5)),
    sb.from('time_entries').select('id,staff(full_name),service_notes(id)').not('clock_out', 'is', null).gte('clock_out', iso(now - 7 * 864e5)),
    sb.from('service_notes').select('id').is('rn_reviewed_at', null),
    sb.from('shifts').select('id,starts_at,ends_at,staff(full_name),clients(full_name)').gte('starts_at', iso(now - 6 * 36e5)).lt('starts_at', iso(now + 24 * 36e5)).order('starts_at'),
    sb.from('clients').select('id,next_review_on,care_plan,care_plan_approved_at').eq('active', true),
    sb.from('tlogs').select('level').is('reviewed_at', null).in('level', ['High', 'Medium']),
    sb.from('rn_visits').select('client_id,next_due_on,visit_on').order('visit_on', { ascending: false }),
  ])

  const items: Item[] = []
  const n = (c: number, one: string, many: string) => `${c} ${c === 1 ? one : many}`
  const bs = (binders.data ?? []).map((b) => {
    const reqs = (b.requirements ?? []).map((r) => ({ ...r, ...docStatus(r) }))
    reqs.filter((r) => r.color !== 'green').forEach((r) =>
      items.push({ color: r.color, text: r.title, sub: `Binder ${b.number} · ${b.title}`, label: r.label, href: `/binders/${b.id}` }))
    return { ...b, reqs, color: worst(reqs.map((r) => r.color)) }
  })

  type Name = { full_name: string } | { full_name: string }[] | null
  const name = (s: Name) => (Array.isArray(s) ? s[0]?.full_name : s?.full_name) ?? 'Unknown'
  ;(open.data ?? []).forEach((t) => items.push({ color: 'red', text: `${name(t.staff as Name)} hasn’t clocked out`, sub: 'Open for more than 12 hours', label: 'Missing clock-out', href: '/clock' }))
  const noNote = (ended.data ?? []).filter((t) => !one(t.service_notes))
  if (noNote.length) items.push({ color: 'red', text: (() => { const who = [...new Set(noNote.map((t) => name(t.staff as Name)))]; return noNote.length === 1 ? `${who[0]} hasn’t written a Zova-Log yet` : `${noNote.length} visits have no Zova-Log yet` })(), sub: [...new Set(noNote.map((t) => name(t.staff as Name)))].join(', '), label: 'Missing Zova-Log', href: '/notifications' })
  const un = unreviewed.data?.length ?? 0
  if (un) items.push({ color: 'yellow', text: `${n(un, 'Zova-Log', 'Zova-Logs')} waiting for RN sign-off`, sub: 'Zova-Logs', label: 'Waiting', href: '/tlogs?open=1' })
  const tl = tlogs.data ?? []
  const hi = tl.filter((t) => t.level === 'High').length
  if (hi) items.push({ color: 'red', text: hi === 1 ? 'A High Zova-Log is waiting for RN review' : `${hi} High Zova-Logs are waiting for RN review`, sub: 'RN oversight', label: 'High', href: '/oversight' })
  if (tl.length - hi) items.push({ color: 'yellow', text: `${n(tl.length - hi, 'Medium Zova-Log', 'Medium Zova-Logs')} waiting for review`, sub: 'RN oversight', label: 'Medium', href: '/oversight' })
  const active = reviews.data ?? []
  const unapproved = active.filter((c) => c.care_plan && !c.care_plan_approved_at).length
  if (unapproved) items.push({ color: 'yellow', text: `${n(unapproved, 'care plan', 'care plans')} waiting for RN approval`, sub: 'RN oversight', label: 'Waiting', href: '/oversight' })
  const rnColors = rnDue(active.map((c) => c.id), rnv.data ?? []).map((r) => r.color)
  const rnRed = rnColors.filter((c) => c === 'red').length, rnYellow = rnColors.filter((c) => c === 'yellow').length
  if (rnRed) items.push({ color: 'red', text: rnRed === 1 ? 'One client is overdue for an RN visit' : `${rnRed} clients are overdue for an RN visit`, sub: 'Missing or overdue supervision', label: 'Overdue', href: '/oversight' })
  if (rnYellow) items.push({ color: 'yellow', text: `${n(rnYellow, 'RN visit', 'RN visits')} due within 30 days`, sub: 'RN oversight', label: 'Due soon', href: '/oversight' })
  const rv = active.filter((c) => c.next_review_on).map((c) => status({ completed_on: 'x', due_on: c.next_review_on })).filter((s) => s.color !== 'green')
  const od = rv.filter((s) => s.color === 'red').length
  if (od) items.push({ color: 'red', text: `${n(od, 'service-plan review is', 'service-plan reviews are')} overdue`, sub: 'Clients', label: 'Overdue', href: '/people' })
  if (rv.length - od) items.push({ color: 'yellow', text: `${n(rv.length - od, 'service-plan review', 'service-plan reviews')} due within 30 days`, sub: 'Clients', label: 'Due soon', href: '/people' })

  items.sort((a, b) => (a.color === b.color ? 0 : a.color === 'red' ? -1 : 1))
  const allReqs = bs.flatMap((b) => b.reqs)
  const pct = allReqs.length ? Math.round((100 * allReqs.filter((r) => r.color === 'green').length) / allReqs.length) : 0
  const briefingMetrics = {
    upcoming: shifts.error ? null : (shifts.data ?? []).filter(v => Date.parse(v.starts_at) >= now).length,
    missingNotes: ended.error ? null : noNote.length,
    awaitingReview: unreviewed.error ? null : un,
  }
  return { unverified: [binders, open, ended, unreviewed, shifts, reviews, tlogs, rnv].some((r) => !!r.error), briefingMetrics, binders: bs, items, shifts: shifts.data ?? [], overall: worst(bs.map((b) => b.color)), pct, name }
}
