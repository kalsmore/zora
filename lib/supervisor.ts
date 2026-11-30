import { admin } from './db'
import { ai } from './briefing'
import { aiKilled } from './aikill'
import { runClaimed } from './agent'
import { siteFrom } from './site'
import { logErr } from './redact'

// The AI supervisor: watches one agency's activity, writes notes, opens incidents, acts within its tiers, tells the owner and admins.
// Privacy (owner's decision, 2026-11-30): it reads only the who/what/when of the audit log (time, person id, action, table),
// never record contents. The AI model receives numbers only; names and ids stay in the database for the owner to see.
// Off until the owner or an admin switches it on (settings key 'supervisor'); the platform kill switch stops every action and AI call.
type Scoped = ReturnType<typeof admin>

// Tier 1 runs at once. Tier 2 runs after an undo window, re-checked at run time, and stays undoable on Coverage.
// Everything else (clock-out times, email, money, clinical records, staff access, anything to families) always waits for a person.
export const TIER1 = ['remind_note', 'remind_credential', 'remind_clockout', 'binder_review']
export const TIER2 = ['reassign_shift', 'balance_shift']
export const HUMAN_ONLY = ['fix_clockout', 'send_email', 'attention']

// Undo window: an hour, or 15 minutes when the visit starts within 2 hours (a no-show cannot wait an hour).
export function windowMs(startsAt: string | undefined, now = Date.now()): number {
  const left = startsAt ? Date.parse(startsAt) - now : Infinity
  return left < 2 * 36e5 ? 15 * 60e3 : 60 * 60e3
}
export const runsAt = (proposedAt: string, startsAt: string | undefined, now = Date.now()) => Date.parse(proposedAt) + windowMs(startsAt, now)

// ---- 1. Activity: counts from the audit log ------------------------------------------------------------------------
export type LogRow = { at: string; actor: string | null; action: string; table_name: string }
export type Activity = {
  since: string; until: string; changes: number; people: number; signIns: number; failedSignIns: number; resets: number; mfaResets: number
  offHours: number; timeEdits: number; byTable: Record<string, { insert: number; update: number; delete: number }>; deletesByActor: Record<string, number>
}
// The supervisor's own bookkeeping is not "activity".
const IGNORE = new Set(['ai_notes', 'settings', 'agent_proposals', 'agent_autonomy', 'audit_log', 'reminder_log', 'ai_trace', 'ai_actions', 'chat_log', 'briefings', 'briefing_delivery', 'undo_log'])
const AUTH: Record<string, keyof Activity> = { sign_in: 'signIns', sign_in_failed: 'failedSignIns', password_reset: 'resets', mfa_reset: 'mfaResets' }
const hourIn = (iso: string) => Number(new Date(iso).toLocaleString('en-US', { timeZone: 'America/Chicago', hour: 'numeric', hourCycle: 'h23' }))

export function summarize(rows: LogRow[], since: string, until: string): Activity {
  const act: Activity = { since, until, changes: 0, people: 0, signIns: 0, failedSignIns: 0, resets: 0, mfaResets: 0, offHours: 0, timeEdits: 0, byTable: {}, deletesByActor: {} }
  const people = new Set<string>()
  for (const r of rows) {
    if (r.table_name === 'auth') { const k = AUTH[r.action]; if (k) (act[k] as number)++; continue }
    if (IGNORE.has(r.table_name) || !['insert', 'update', 'delete'].includes(r.action)) continue
    const t = (act.byTable[r.table_name] ??= { insert: 0, update: 0, delete: 0 })
    t[r.action as 'insert']++
    act.changes++
    if (r.actor) {
      people.add(r.actor)
      if (r.action === 'delete') act.deletesByActor[r.actor] = (act.deletesByActor[r.actor] ?? 0) + 1
      if (hourIn(r.at) < 5) act.offHours++ // midnight to 5 am, agency time
    }
    if (r.table_name === 'time_entries' && r.action === 'update') act.timeEdits++
  }
  act.people = people.size
  return act
}

const LABEL: Record<string, string> = { shifts: 'visits', time_entries: 'clock records', service_notes: 'RN reviews', tlogs: 'Zova-Logs', clients: 'client records', staff: 'staff records', requirements: 'binder items', messages: 'messages', invoices: 'invoices', authorizations: 'authorizations', company_documents: 'company documents', esign_envelopes: 'e-signature documents', esign_signers: 'signers', esign_events: 'signing events', announcements: 'announcements', family_updates: 'family updates', candidates: 'recruiting candidates', invites: 'staff invitations' }
// The note a person reads. Built from counts only.
export function activityText(a: Activity): string {
  const parts = Object.entries(a.byTable).sort((x, y) => sum(y[1]) - sum(x[1])).slice(0, 6)
    .map(([t, c]) => `${LABEL[t] ?? t.replace(/_/g, ' ')}: ${[c.insert && `${c.insert} added`, c.update && `${c.update} changed`, c.delete && `${c.delete} removed`].filter(Boolean).join(', ')}`)
  const auth = [a.signIns && `${a.signIns} sign-in${a.signIns > 1 ? 's' : ''}`, a.failedSignIns && `${a.failedSignIns} failed sign-in${a.failedSignIns > 1 ? 's' : ''}`, a.resets && `${a.resets} password reset${a.resets > 1 ? 's' : ''}`].filter(Boolean).join(', ')
  return `${a.changes} change${a.changes === 1 ? '' : 's'} by ${a.people} ${a.people === 1 ? 'person' : 'people'}.${parts.length ? ` ${parts.join('; ')}.` : ''}${auth ? ` ${auth[0].toUpperCase() + auth.slice(1)}.` : ''}`
}
const sum = (c: { insert: number; update: number; delete: number }) => c.insert + c.update + c.delete

// ---- 2. Incidents: fixed rules, each with what to do ------------------------------------------------------------------
export type Incident = { dedupe: string; severity: 'warn' | 'high'; title: string; body: string; actor?: string; condition?: boolean }
export const LIMITS = { deletes: 20, failedSignIns: 10, timeEdits: 15, offHours: 10, failedActions: 3, stale: 5 }
export function findIncidents(a: Activity, ctx: { failed24h: number; stalePending: number; day: string }): Incident[] {
  const out: Incident[] = []
  for (const [actor, n] of Object.entries(a.deletesByActor)) if (n >= LIMITS.deletes)
    out.push({ dedupe: `del:${actor}:${ctx.day}`, severity: 'high', actor, title: 'Many records deleted by one person', body: `${n} records were deleted by one person within an hour. Check with them that this was intended. Deleted visits can be restored from Coverage → Undo within its window; ask the platform operator about anything else.` })
  if (a.failedSignIns >= LIMITS.failedSignIns)
    out.push({ dedupe: `signin:${ctx.day}`, severity: 'high', title: 'Repeated failed sign-ins', body: `${a.failedSignIns} failed sign-in attempts on your staff accounts within an hour. Someone may be guessing passwords. Sign-in is already rate-limited; check the Audit log for which accounts, and ask those people to change their password.` })
  if (a.mfaResets > 0)
    out.push({ dedupe: `mfa:${ctx.day}`, severity: 'warn', title: 'Two-step sign-in was reset', body: `${a.mfaResets} two-step sign-in reset${a.mfaResets > 1 ? 's were' : ' was'} done. Confirm each one was requested by the person themselves (a lost phone).` })
  if (a.timeEdits >= LIMITS.timeEdits)
    out.push({ dedupe: `time:${ctx.day}`, severity: 'warn', title: 'Many clock records changed', body: `${a.timeEdits} clock-in/out records were changed within an hour. Every change keeps its reason and the original time; review them on My time before payroll or billing.` })
  if (a.offHours >= LIMITS.offHours)
    out.push({ dedupe: `night:${ctx.day}`, severity: 'warn', title: 'Unusual overnight activity', body: `${a.offHours} changes were made between midnight and 5 am. If nobody was working, check the Audit log and reset the passwords involved.` })
  if (ctx.failed24h >= LIMITS.failedActions)
    out.push({ dedupe: `failed:${ctx.day}`, condition: true, severity: 'warn', title: 'AI actions could not finish', body: `${ctx.failed24h} actions failed in the last 24 hours. Reminders are retried once on their own; the rest are listed on the AI agent page with the reason.` })
  if (ctx.stalePending >= LIMITS.stale)
    out.push({ dedupe: `stale:${ctx.day}`, condition: true, severity: 'warn', title: 'Decisions waiting more than two days', body: `${ctx.stalePending} suggestions have waited over 48 hours. Approve or dismiss them on the AI agent page so the list stays useful.` })
  return out
}

// ---- 3. The AI: numbers in, a short note out --------------------------------------------------------------------------
export type DayMetrics = { changes: number; people: number; signIns: number; failedSignIns: number; openIncidents: number; highIncidents: number; autoDone: number; waiting: number; failed: number; visitsAdded: number; logsWritten: number; clockChanges: number }
export function dailyPrompt(m: DayMetrics): string {
  const n = (x: number) => (Number.isFinite(x) ? Math.max(0, Math.round(x)) : 0) // numbers only: nothing else can reach the model
  return `You are the supervising assistant of a home care agency, writing the owner's end-of-day note. Plain text, no markdown, under 120 words, calm and professional, first person.
Facts for the last 24 hours (counts only):
- changes recorded: ${n(m.changes)} by ${n(m.people)} people; visits added: ${n(m.visitsAdded)}; Zova-Logs written: ${n(m.logsWritten)}; clock records changed: ${n(m.clockChanges)}
- sign-ins: ${n(m.signIns)}; failed sign-ins: ${n(m.failedSignIns)}
- open incidents: ${n(m.openIncidents)} (${n(m.highIncidents)} urgent)
- actions I completed on my own: ${n(m.autoDone)}; decisions waiting for the owner: ${n(m.waiting)}; actions that failed: ${n(m.failed)}
Say what happened, whether anything needs attention, and the single most useful next step. Use only these numbers. Never invent names, numbers, web addresses or ids.`
}
// Only plain prose under a size limit is kept; anything else falls back to the built-in note.
export function cleanAi(t: string | null | undefined): string | null {
  const s = (t ?? '').replace(/[*#`_]/g, '').trim()
  if (s.length < 40 || s.length > 1500 || /https?:|www\.|@|[0-9a-f]{8}-[0-9a-f]{4}/i.test(s)) return null
  return s
}
export function dailyText(m: DayMetrics): string {
  const urgent = m.highIncidents ? ` ${m.highIncidents} urgent incident${m.highIncidents > 1 ? 's need' : ' needs'} you first.` : ''
  return `In the last 24 hours ${m.people} ${m.people === 1 ? 'person' : 'people'} made ${m.changes} changes: ${m.visitsAdded} visits added, ${m.logsWritten} Zova-Logs written, ${m.clockChanges} clock records changed. ${m.signIns} sign-ins, ${m.failedSignIns} failed. I completed ${m.autoDone} actions on my own; ${m.waiting} decisions wait for you and ${m.failed} failed.${urgent}${m.openIncidents ? ` ${m.openIncidents} incident${m.openIncidents > 1 ? 's are' : ' is'} open.` : ' No open incidents.'}`
}
// The AI is given at most `ms`; a slow or missing model never holds up the job.
async function aiNote(m: DayMetrics, ms: number): Promise<string | null> {
  const p = dailyPrompt(m)
  const r = await Promise.race([ai(p, p, { deidentified: true }).catch(() => null), new Promise<null>((ok) => setTimeout(() => ok(null), ms))])
  return cleanAi(r?.text)
}

// ---- 4. One run for one agency ---------------------------------------------------------------------------------------
const setting = async (a: Scoped, key: string) => String((await a.from('settings').select('value').eq('key', key).maybeSingle()).data?.value ?? '')
const put = (a: Scoped, key: string, value: string) => a.from('settings').upsert({ key, value })
export const supervisorOn = async (a: Scoped) => (await setting(a, 'supervisor')) === 'on'
const chicagoDay = (d: Date) => d.toLocaleDateString('en-CA', { timeZone: 'America/Chicago' })

async function dayMetrics(a: Scoped, now: number): Promise<DayMetrics> {
  const since = new Date(now - 864e5).toISOString()
  const { data: rows } = await a.from('audit_log').select('at,actor,action,table_name').gte('at', since).order('at', { ascending: false }).limit(20000)
  const act = summarize((rows ?? []) as LogRow[], since, new Date(now).toISOString())
  const c = (q: any) => q.then((r: any) => r.count ?? 0)
  const [openIncidents, highIncidents, autoDone, waiting, failed] = await Promise.all([
    c(a.from('ai_notes').select('id', { count: 'exact', head: true }).eq('status', 'open')),
    c(a.from('ai_notes').select('id', { count: 'exact', head: true }).eq('status', 'open').eq('severity', 'high')),
    c(a.from('agent_proposals').select('id', { count: 'exact', head: true }).or('result.like.Auto:%,result.like.Supervisor:%').gte('decided_at', since)),
    c(a.from('agent_proposals').select('id', { count: 'exact', head: true }).eq('status', 'pending')),
    c(a.from('agent_proposals').select('id', { count: 'exact', head: true }).eq('status', 'failed').gte('at', since)),
  ])
  return { changes: act.changes, people: act.people, signIns: act.signIns, failedSignIns: act.failedSignIns, openIncidents, highIncidents, autoDone, waiting, failed,
    visitsAdded: act.byTable.shifts?.insert ?? 0, logsWritten: act.byTable.tlogs?.insert ?? 0, clockChanges: act.byTable.time_entries?.update ?? 0 }
}

// The end-of-day note (also the "Summarize now" button). AI-written when a model is available, otherwise the built-in text.
export async function writeSummary(a: Scoped, o: { now?: number; ms?: number; dedupe?: string } = {}): Promise<string> {
  const now = o.now ?? Date.now(), m = await dayMetrics(a, now)
  const body = ((await aiKilled()) ? null : await aiNote(m, o.ms ?? 10_000)) ?? dailyText(m)
  await a.from('ai_notes').upsert({ kind: 'daily', severity: m.highIncidents ? 'high' : m.openIncidents ? 'warn' : 'info', status: 'noted', dedupe: o.dedupe ?? `day:${chicagoDay(new Date(now))}`, title: 'Daily summary', body, metrics: m }, { onConflict: 'org_id,dedupe' })
  return body
}

// `killed` is for tests only; the job always reads the platform kill switch.
export async function supervise(a: Scoped, org: string, o: { now?: number; killed?: boolean } = {}): Promise<string> {
  if (!(await supervisorOn(a))) return 'supervisor off'
  const now = o.now ?? Date.now(), iso = (ms: number) => new Date(ms).toISOString(), day = chicagoDay(new Date(now))
  const killed = o.killed ?? (await aiKilled())
  const done: string[] = []

  // Watch: the audit log since the last activity note (at most a day back).
  const seen = Math.max(Date.parse((await setting(a, 'supervisor_seen')) || iso(now - 36e5)) || now - 36e5, now - 864e5)
  const { data: rows } = await a.from('audit_log').select('at,actor,action,table_name').gte('at', iso(seen)).order('at', { ascending: false }).limit(5000)
  const act = summarize((rows ?? []) as LogRow[], iso(seen), iso(now))
  const [{ count: failed24h }, { count: stalePending }] = await Promise.all([
    a.from('agent_proposals').select('id', { count: 'exact', head: true }).eq('status', 'failed').gte('at', iso(now - 864e5)),
    a.from('agent_proposals').select('id', { count: 'exact', head: true }).eq('status', 'pending').lt('at', iso(now - 2 * 864e5)),
  ])
  const found = findIncidents(act, { failed24h: failed24h ?? 0, stalePending: stalePending ?? 0, day })
  if (found.length) await a.from('ai_notes').upsert(found.map((i) => ({ kind: 'incident', status: 'open', severity: i.severity, dedupe: i.dedupe, title: i.title, body: i.body, actor: i.actor ?? null, metrics: { condition: !!i.condition } })), { onConflict: 'org_id,dedupe', ignoreDuplicates: true })
  // A condition that has cleared closes its incident on its own; events (deletions, sign-ins) wait for a person to review them.
  const live = new Set(found.map((i) => i.dedupe))
  const { data: open } = await a.from('ai_notes').select('id,dedupe').eq('kind', 'incident').eq('status', 'open').eq('metrics->>condition', 'true')
  for (const r of (open ?? []) as { id: string; dedupe: string }[]) if (!live.has(r.dedupe)) await a.from('ai_notes').update({ status: 'resolved', resolved_at: iso(now), resolution: 'Cleared on its own' }).eq('id', r.id).eq('status', 'open')
  done.push(`${found.length} finding(s)`)

  // Notes: one activity note an hour when something happened.
  if (now - seen >= 60 * 60e3) {
    if (act.changes || act.signIns || act.failedSignIns) await a.from('ai_notes').upsert({ kind: 'activity', dedupe: `act:${iso(now).slice(0, 13)}`, title: 'Activity this hour', body: activityText(act), metrics: { ...act, deletesByActor: undefined } }, { onConflict: 'org_id,dedupe', ignoreDuplicates: true })
    await put(a, 'supervisor_seen', iso(now))
  }

  // Act within the tiers (nothing at all while the platform kill switch is on).
  if (!killed) {
    let n = 0
    const { data: t1 } = await a.from('agent_proposals').select('id,kind,payload').eq('status', 'pending').in('kind', TIER1).limit(50)
    for (const p of t1 ?? []) if (await runClaimed(a, p, 'Supervisor: ')) n++
    // A reminder that failed (a passing database error) is retried once.
    const { data: bad } = await a.from('agent_proposals').select('id,payload').eq('status', 'failed').in('kind', TIER1).gte('at', iso(now - 864e5)).limit(20)
    for (const p of (bad ?? []) as { id: string; payload: any }[]) if (!p.payload?.retried && !p.payload?.failed) await a.from('agent_proposals').update({ status: 'pending', result: null, payload: { ...p.payload, retried: true } }).eq('id', p.id).eq('status', 'failed')
    const { data: t2 } = await a.from('agent_proposals').select('id,at,kind,payload').eq('status', 'pending').in('kind', TIER2).limit(30)
    const ids = (t2 ?? []).map((p: any) => p.payload?.shift_id).filter(Boolean)
    const { data: sh } = ids.length ? await a.from('shifts').select('id,starts_at').in('id', ids) : { data: [] }
    const start = new Map((sh ?? []).map((s: any) => [s.id, s.starts_at]))
    for (const p of (t2 ?? []) as any[]) if (p.payload?.staff_id && now >= runsAt(p.at, start.get(p.payload.shift_id), now) && (await runClaimed(a, p, 'Supervisor: '))) n++
    done.push(`${n} action(s)`)
  }

  // Tell the owner and admins about urgent incidents, once each.
  done.push(await notify(a, org))

  // The end-of-day note, once a day after 6 pm agency time.
  const hour = Number(new Date(now).toLocaleString('en-US', { timeZone: 'America/Chicago', hour: 'numeric', hourCycle: 'h23' }))
  if (hour >= 18 && (await setting(a, 'supervisor_daily')) !== day) { await writeSummary(a, { now }); await put(a, 'supervisor_daily', day); done.push('daily note') }
  return `Supervisor: ${done.join(', ')}`
}

async function notify(a: Scoped, org: string): Promise<string> {
  const { data: urgent } = await a.from('ai_notes').select('id,title,body').eq('kind', 'incident').eq('status', 'open').eq('severity', 'high').is('notified_at', null).limit(10)
  if (!urgent?.length) return 'nothing urgent'
  const key = process.env.RESEND_API_KEY, from = process.env.EMAIL_FROM
  if (!key || !from) return 'urgent incident not emailed (email is not set up)'
  const { data: people } = await a.from('staff').select('email').in('role', ['owner', 'admin']).eq('active', true)
  const to = [...new Set((people ?? []).map((p: any) => String(p.email ?? '').trim()).filter((e) => /^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(e)))]
  if (!to.length) return 'urgent incident not emailed (no owner or admin address)'
  const site = siteFrom(process.env, null)
  const text = `The AI supervisor found ${urgent.length === 1 ? 'something that needs' : `${urgent.length} things that need`} your attention now.\n\n${urgent.map((u: any) => `• ${u.title}\n  ${u.body}`).join('\n\n')}\n\n${site ? `Review and mark them reviewed: ${site}/agent` : 'Review them on the AI agent page.'}\n`
  try {
    const r = await fetch('https://api.resend.com/emails', { method: 'POST', headers: { Authorization: `Bearer ${key}`, 'content-type': 'application/json' },
      body: JSON.stringify({ from, to, subject: `Urgent: ${urgent[0].title}${urgent.length > 1 ? ` (+${urgent.length - 1} more)` : ''}`, text }) })
    if (!r.ok) return `urgent incident not emailed (${r.status})`
  } catch (e) { logErr(`supervisor email ${org}`, e); return 'urgent incident not emailed' }
  await a.from('ai_notes').update({ notified_at: new Date().toISOString() }).in('id', urgent.map((u: any) => u.id))
  return `${urgent.length} urgent incident(s) emailed`
}
