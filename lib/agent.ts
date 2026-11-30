import { sniff } from '@/lib/upload'
import { randomUUID } from 'node:crypto'
import { admin, icc, ICC_ORG } from './db'

// Agencies the scheduled jobs serve: every agency with an active plan (ICC included), least recently served first, so
// when one run cannot reach them all, the next run starts with the ones that waited. Scheduled job: no session.
export async function activeAgencies(): Promise<string[]> {
  const a = admin()
  const [{ data: orgs }, { data: last }] = await Promise.all([a.from('orgs').select('id').eq('status', 'active'), a.from('settings').select('org_id,value').eq('key', 'agent_last_run')])
  const when = new Map((last ?? []).map((r: { org_id: string; value: string }) => [r.org_id, r.value]))
  return (orgs ?? []).map((o: { id: string }) => o.id).sort((x: string, y: string) => String(when.get(x) ?? '').localeCompare(String(when.get(y) ?? '')))
}
import { ownerEmail, brand } from './brand'
import { siteIssues, siteFixes } from './sitecheck'
import { ai } from './briefing'
import { buildAlert } from './alertmail'
import { reviewPdf, pdfReviewReady } from './pdfreview'
import { docStatus, day } from './readiness'
import { dlabel, dkey, tm, entriesFor, visitState } from './ops'
import { aiKilled } from './aikill'
import { siteFrom } from './site'

// `a` is always one agency's scoped client (adminFor(org) / mine() / icc()). Nothing here defaults to ICC.
type Scoped = ReturnType<typeof admin>
type P = { dedupe: string; kind: 'reassign_shift' | 'balance_shift' | 'attention' | 'remind_note' | 'remind_credential' | 'binder_review' | 'send_email' | 'remind_clockout' | 'fix_clockout'; title: string; detail: string; payload: Record<string, unknown> }

// The agent looks for work and PROPOSES it. Nothing is changed until a person approves (see execute below).
export async function runAgent(a: Scoped): Promise<number> {
  const now = Date.now(), out: P[] = []
  const iso = (ms: number) => new Date(ms).toISOString()
  // A run that died mid-action leaves 'Running…' behind. Never retry it blindly: mark it so a person checks.
  await a.from('agent_proposals').update({ status: 'failed', result: 'Uncertain: the run stopped before confirming. Check the record, then ignore or redo.' }).eq('status', 'approved').eq('result', 'Running…').lt('decided_at', iso(now - 10 * 60e3))

  // 1. Visits in the next 14 days nobody is working -> propose a free caregiver.
  const [{ data: shifts }, { data: crew }] = await Promise.all([
    a.from('shifts').select('id,starts_at,ends_at,staff_id,staff(full_name,active),clients(full_name,address)').gte('starts_at', iso(now - 4 * 36e5)).lte('starts_at', iso(now + 14 * 864e5)).order('starts_at'), // two weeks ahead: an open shift is covered long before it starts
    a.from('staff').select('id,full_name,city').eq('active', true).eq('role', 'contractor').order('full_name'),
  ])
  // A caregiver with an overdue credential or training is never offered a visit.
  const { data: lapsed } = await a.from('requirements').select('assignee_id').is('completed_on', null).not('assignee_id', 'is', null).lt('due_on', iso(now).slice(0, 10))
  const blocked = new Set((lapsed ?? []).map((r: any) => r.assignee_id))
  const town = (x: unknown) => String(x ?? '').split(',')[0].trim().toLowerCase() // "Edina, MN" -> "edina"; the client's town is the only location the records hold
  const ent = await entriesFor(a, (shifts ?? []).map((x: any) => x.id))
  // Escalation: a caregiver we already tried for a visit is never picked again, and each new no-show gets its own proposal.
  const { data: past } = await a.from('agent_proposals').select('payload').eq('kind', 'reassign_shift').gte('at', iso(now - 7 * 864e5))
  const tried = new Map<string, Set<string>>()
  for (const r of (past ?? []) as any[]) if (r.payload?.shift_id && r.payload?.staff_id) tried.set(r.payload.shift_id, (tried.get(r.payload.shift_id) ?? new Set()).add(r.payload.staff_id))
  // Fairness: offer visits to the caregiver with the fewest visits in the window first, so caregivers with no client get work before busy ones.
  const load = new Map<string, number>(), planned = new Map<string, [string, string][]>()
  for (const s of (shifts ?? []) as any[]) if (s.staff_id) load.set(s.staff_id, (load.get(s.staff_id) ?? 0) + 1)
  const byLoad = (clientAddr?: unknown) => [...(crew ?? [])].filter((c: any) => !blocked.has(c.id)).sort((x: any, y: any) => Number(town(y.city) === town(clientAddr) && !!town(clientAddr)) - Number(town(x.city) === town(clientAddr) && !!town(clientAddr)) || (load.get(x.id) ?? 0) - (load.get(y.id) ?? 0) || x.full_name.localeCompare(y.full_name)) // same town first, then fewest visits
  for (const s of (shifts ?? []) as any[]) {
    const st = Array.isArray(s.staff) ? s.staff[0] : s.staff, cl = Array.isArray(s.clients) ? s.clients[0] : s.clients
    const why = !s.staff_id ? 'no caregiver is assigned' : st?.active === false ? 'caregiver is inactive' : visitState(s, ent.get(s.id), now) === 'missed' ? 'no clock-in yet' : ''
    if (!why) continue
    let pick: any = null
    for (const c of byLoad(cl?.address)) {
      if (c.id === s.staff_id || tried.get(s.id)?.has(c.id)) continue
      if ((planned.get(c.id) ?? []).some(([f, t]) => f < s.ends_at && t > s.starts_at)) continue // already offered another visit at this time in this run
      const { data: clash } = await a.from('shifts').select('id').eq('staff_id', c.id).lt('starts_at', s.ends_at).gt('ends_at', s.starts_at).limit(1)
      if (!clash?.length) { pick = c; planned.set(c.id, [...(planned.get(c.id) ?? []), [s.starts_at, s.ends_at]]); load.set(c.id, (load.get(c.id) ?? 0) + 1); break }
    }
    out.push({ dedupe: `reassign:${s.id}:${s.staff_id ?? 'open'}`, kind: 'reassign_shift', title: `Cover ${cl?.full_name}'s visit ${dlabel(dkey(s.starts_at))} ${tm(s.starts_at)}`,
      detail: pick ? `${why[0].toUpperCase() + why.slice(1)}. ${pick.full_name} is free for ${tm(s.starts_at)}–${tm(s.ends_at)} and can take it.` : `${why[0].toUpperCase() + why.slice(1)}, and no other active caregiver is free at that time (everyone free was already tried). Needs you.`,
      payload: pick ? { shift_id: s.id, staff_id: pick.id } : {} })
  }
  // 1b. A caregiver with no visits at all gets one: move the latest upcoming visit (most notice) from the busiest caregiver, only if it causes no clash.
  for (const idle of crew ?? []) {
    if ((load.get(idle.id) ?? 0) > 0 || blocked.has(idle.id)) continue
    const cands = ((shifts ?? []) as any[]).filter((x) => x.staff_id && x.staff_id !== idle.id && Date.parse(x.starts_at) >= now + 12 * 36e5 && (load.get(x.staff_id) ?? 0) >= 2 && (Array.isArray(x.staff) ? x.staff[0] : x.staff)?.active !== false)
      .sort((x, y) => Number(town((Array.isArray(y.clients) ? y.clients[0] : y.clients)?.address) === town(idle.city) && !!town(idle.city)) - Number(town((Array.isArray(x.clients) ? x.clients[0] : x.clients)?.address) === town(idle.city) && !!town(idle.city)) || (load.get(y.staff_id) ?? 0) - (load.get(x.staff_id) ?? 0) || Date.parse(y.starts_at) - Date.parse(x.starts_at))
    for (const s of cands) {
      if ((planned.get(idle.id) ?? []).some(([f, t]) => f < s.ends_at && t > s.starts_at)) continue
      const { data: clash } = await a.from('shifts').select('id').eq('staff_id', idle.id).lt('starts_at', s.ends_at).gt('ends_at', s.starts_at).limit(1)
      if (clash?.length) continue
      const cl = Array.isArray(s.clients) ? s.clients[0] : s.clients, from = Array.isArray(s.staff) ? s.staff[0] : s.staff
      out.push({ dedupe: `balance:${s.id}:${idle.id}`, kind: 'balance_shift', title: `Give ${idle.full_name} work: ${cl?.full_name}'s visit ${dlabel(dkey(s.starts_at))} ${tm(s.starts_at)}`,
        detail: `${idle.full_name} has no visits in the next 14 days and is free for ${tm(s.starts_at)}–${tm(s.ends_at)}. ${from?.full_name} has ${load.get(s.staff_id)} visits, so this one moves to ${idle.full_name}. Both are told.`,
        payload: { shift_id: s.id, staff_id: idle.id, from_staff_id: s.staff_id } })
      planned.set(idle.id, [...(planned.get(idle.id) ?? []), [s.starts_at, s.ends_at]]); load.set(idle.id, 1); load.set(s.staff_id, (load.get(s.staff_id) ?? 1) - 1)
      break
    }
  }
  // 2. Finished visits with no Zova-Log after a day -> propose a reminder message to the caregiver.
  const { data: done } = await a.from('time_entries').select('id,staff_id,clock_out,staff(full_name),service_notes(id)').not('clock_out', 'is', null).lt('clock_out', iso(now - 24 * 36e5)).gte('clock_out', iso(now - 7 * 864e5))
  for (const e of (done ?? []) as any[]) {
    if (Array.isArray(e.service_notes) ? e.service_notes.length : e.service_notes) continue
    const st = Array.isArray(e.staff) ? e.staff[0] : e.staff
    out.push({ dedupe: `note:${e.id}`, kind: 'remind_note', title: `Remind ${st?.full_name} to finish a Zova-Log`, detail: 'A visit ended more than 24 hours ago and has no Zova-Log.',
      payload: { staff_id: e.staff_id, subject: 'Zova-Log needed', body: 'Your visit from yesterday still has no Zova-Log. Please add it today. Thank you.' } })
  }
  // 2b. Still clocked in well after the visit was due to end -> propose a clock-out reminder.
  const { data: open } = await a.from('time_entries').select('id,staff_id,shifts(ends_at),staff(full_name)').is('clock_out', null)
  for (const e of (open ?? []) as any[]) {
    const sh = Array.isArray(e.shifts) ? e.shifts[0] : e.shifts, st = Array.isArray(e.staff) ? e.staff[0] : e.staff
    if (!sh || Date.parse(sh.ends_at) + 30 * 60e3 > now) continue
    if (Date.parse(sh.ends_at) + 2 * 36e5 < now) out.push({ dedupe: `fixout:${e.id}`, kind: 'fix_clockout', title: `Close ${st?.full_name}'s clock-out at the scheduled end (${tm(sh.ends_at)})`, detail: 'Still clocked in more than 2 hours after the visit was due to end. Approve ONLY if you have confirmed the caregiver finished at the scheduled time. Otherwise set the real time on Clock in/out or tell Ask AI, e.g. “clock out Lisa at 6:39 AM Nov 26”. Never runs automatically.',
      payload: { entry_id: e.id, at: sh.ends_at } })
    out.push({ dedupe: `late:${e.id}`, kind: 'remind_clockout', title: `${st?.full_name} has not clocked out`, detail: 'Still clocked in more than 30 minutes after the visit was due to end.',
      payload: { staff_id: e.staff_id, subject: 'Please clock out', body: 'Your visit was due to end a while ago and you are still clocked in. Please clock out now, or message the office if you are still with the client.' } })
  }
  // 3. Credentials/training due within 14 days -> propose a reminder.
  const { data: reqs } = await a.from('requirements').select('id,title,due_on,assignee_id,staff:assignee_id(full_name)').is('completed_on', null).not('assignee_id', 'is', null).not('due_on', 'is', null).lte('due_on', iso(now + 14 * 864e5).slice(0, 10))
  for (const r of (reqs ?? []) as any[]) {
    const st = Array.isArray(r.staff) ? r.staff[0] : r.staff
    out.push({ dedupe: `cred:${r.id}:${r.due_on}`, kind: 'remind_credential', title: `Remind ${st?.full_name}: ${r.title} due ${r.due_on}`, detail: 'Due within 14 days and not marked complete.',
      payload: { staff_id: r.assignee_id, subject: 'Training or credential due soon', body: `${r.title} is due ${r.due_on}. Please complete it and let the office know.` } })
  }
  // 4. Every binder item: missing, overdue or due soon becomes a proposal (once a month), with a reminder to the person responsible if there is one.
  const month = day(new Date(now)).slice(0, 7)
  const { data: items } = await a.from('requirements').select('id,title,label,due_on,evidence_path,assignee_id,binders(number,title)')
  for (const r of (items ?? []) as any[]) {
    const st = docStatus(r), b = Array.isArray(r.binders) ? r.binders[0] : r.binders
    if (!['Overdue', 'Missing', 'Due soon'].includes(st.label)) continue
    out.push({ dedupe: `binder:${r.id}:${st.label}:${month}`, kind: 'binder_review', title: `Binder ${b?.number}: ${r.title} is ${st.label.toLowerCase()}`,
      detail: `${b?.title}. ${r.due_on ? `Due ${r.due_on}. ` : ''}${r.assignee_id ? 'Approving sends a reminder to the person responsible.' : 'No one is assigned, so approving only records that you saw it.'}`,
      payload: { requirement_id: r.id, issues: false, ...(r.assignee_id ? { staff_id: r.assignee_id, subject: 'Binder item needs attention', body: `"${r.title}" is ${st.label.toLowerCase()}${r.due_on ? ` (due ${r.due_on})` : ''}. Please take care of it and tell the office.` } : {}) } })
  }
  // 4. The rest of the app: care plans, authorizations, invoices, RN reviews. Each problem says which page fixes it and clears itself once fixed.
  const issues = await siteIssues(a).catch(() => [])
  out.push(...(await siteFixes(a).catch(() => [])))
  out.push(...issues.map((i) => ({ dedupe: i.key, kind: 'attention' as const, title: i.title, detail: `${i.detail} (${i.page})`, payload: { link: i.link } })))
  const live = new Set(issues.map((i) => i.key))
  const { data: stale } = await a.from('agent_proposals').select('id,dedupe').eq('kind', 'attention').eq('status', 'pending').like('dedupe', 'site:%')
  for (const s of (stale ?? []) as any[]) if (!live.has(s.dedupe)) await a.from('agent_proposals').update({ status: 'rejected', decided_at: iso(now), result: 'Fixed: the problem is gone' }).eq('id', s.id)
  let n = 0
  if (out.length) {
    const { error } = await a.from('agent_proposals').upsert(out, { onConflict: 'org_id,dedupe', ignoreDuplicates: true })
    if (error) throw new Error(`agent save failed: ${error.message}`)
  }
  // Hands-free: kinds the owner switched to "auto" run now, including ones still waiting from earlier runs. Everything else waits for a person.
  const { data: modes } = await a.from('agent_autonomy').select('kind').eq('mode', 'auto')
  const auto = (await aiKilled() ? [] : (modes ?? [])).map((m) => m.kind).filter((k) => AUTO_OK.includes(k) && !NEVER_AUTO.includes(k))
  const { data: waiting } = auto.length ? await a.from('agent_proposals').select('id,kind,payload').eq('status', 'pending').in('kind', auto) : { data: [] }
  for (const m of waiting ?? []) {
    if (m.kind === 'send_email') { // auto only to an address you already approved once
      const { data: prior } = await a.from('agent_proposals').select('id').eq('kind', 'send_email').eq('status', 'approved').not('decided_by', 'is', null).eq('payload->>to', m.payload?.to ?? '').limit(1)
      if (!prior?.length) continue
    }
    if (await runClaimed(a, m, 'Auto: ')) n++
  }
  return n + out.length
}

// Only in-app reminders to staff may ever run on their own. Schedule changes, email and record edits always ask.
export const NEVER_AUTO = ['reassign_shift', 'balance_shift', 'send_email'] // moving visits and sending email always wait for a person
export const AUTO_OK = ['remind_note', 'remind_credential', 'remind_clockout', 'binder_review', 'reassign_shift', 'balance_shift', 'send_email'] // fix_clockout is deliberately NOT here: a person must confirm when care really ended. binder_review auto = flag the item "needs attention" and notify the owner of it; never edits the document

// Whoever takes a visit must hear about it, or it stays open until someone notices.
export async function notifyAssigned(a: ReturnType<typeof admin>, shift_id: string, staff_id: string) {
  const { data: v } = await a.from('shifts').select('starts_at,ends_at,clients(full_name)').eq('id', shift_id).maybeSingle()
  const cl = v && (Array.isArray(v.clients) ? v.clients[0] : v.clients)
  const { error } = await a.from('messages').insert({ staff_id, subject: 'You were assigned a visit', body: `You now have ${cl?.full_name ?? 'a visit'} ${v ? `${dlabel(dkey(v.starts_at))} ${tm(v.starts_at)}–${tm(v.ends_at)}` : ''}. Please clock in when you arrive, or message the office if you cannot go.`, from_office: true })
  if (error) throw new Error('The visit was moved, but the caregiver could not be told. Message them yourself.')
}

// The one central job for one agency: every check, every automatic fix, and a plain summary. The button, the 15-minute job and
// the daily cron call it. Binder PDFs are read by the AI only for ICC (its AI_SEND_DOCS consent; other agencies have not agreed).
export async function runFullAudit(a: Scoped, o: { org: string; pdf?: boolean; digest?: boolean }): Promise<string> {
  const t0 = new Date().toISOString()
  await runAgent(a) // schedule, open shifts, clock-outs, Zova-Logs, credentials, binders
  const pdfs = o.pdf && o.org === ICC_ORG && pdfReviewReady() ? await scanBinderPdfs().catch(() => 0) : 0
  const n = async (status: string, auto = false) => { let q = a.from('agent_proposals').select('id', { count: 'exact', head: true }).eq('status', status); if (status !== 'pending') q = q.gte('decided_at', t0); if (auto) q = q.like('result', 'Auto:%'); return (await q).count ?? 0 }
  const [done, wait, bad] = await Promise.all([n('approved', true), n('pending'), n('failed')])
  const mail = o.digest ? ` ${await sendDigest(a, o.org).catch((e) => (e as Error).message.slice(0, 80))}.` : ''
  return `Full audit finished: schedule, open shifts, clock-outs, Zova-Logs, credentials and binders checked${pdfs ? `, ${pdfs} PDF(s) read` : ''}. The AI fixed ${done} on its own, ${wait} need you, ${bad} could not be done.${mail}`
}

// ICC only (its consent to send documents to the AI). Manual (costs money): reads up to 5 binder PDFs not yet reviewed and proposes a verdict.
export async function scanBinderPdfs(binder?: number): Promise<number> {
  if (!pdfReviewReady()) return 0 // AI paused: spend nothing
  const a = icc()
  let rq = a.from('requirements').select('id,title,evidence_path,binders(number,title)').not('evidence_path', 'is', null).ilike('evidence_path', '%.pdf').order('title')
  if (binder) rq = rq.eq('binder_id', binder) // an upload only reads its own binder
  const { data: reqs } = await rq
  let made = 0
  for (const r of (reqs ?? []) as any[]) {
    if (made >= 5) break
    const dedupe = `pdf:${r.id}:${r.evidence_path}:${day(new Date()).slice(0, 7)}` // re-read every month
    const { data: seen } = await a.from('agent_proposals').select('id').eq('dedupe', dedupe).maybeSingle()
    if (seen) continue
    const b = Array.isArray(r.binders) ? r.binders[0] : r.binders
    const fail = async (why: string) => { await a.from('agent_proposals').upsert({ dedupe: `pdferr:${r.id}:${r.evidence_path}`, kind: 'binder_review', status: 'failed', title: `Binder ${b?.number}: ${r.title} — could not be read`, detail: 'The AI could not read this file yet. It will try again on the next scan.', result: why, payload: { requirement_id: r.id, issues: false, failed: true } }, { onConflict: 'org_id,dedupe' }) }
    const { data: blob, error: dl } = await a.storage.from('evidence').download(r.evidence_path)
    if (!blob) { await fail(`Could not open the stored file (${dl?.message ?? 'missing'})`); continue }
    const bytes = Buffer.from(await blob.arrayBuffer())
    const rv = await reviewPdf(r.title, bytes, `Binder ${b?.number} ${b?.title}, requirement "${r.title}"`)
    if (!rv) { await fail(bytes.length > 20 * 1024 * 1024 ? 'File is over 20 MB' : 'The AI gave no answer'); continue }
    if ('error' in rv) { await fail(rv.error); continue }
    const prop = { dedupe, kind: 'binder_review', title: `Binder ${b?.number}: ${r.title} — ${rv.ok ? 'looks complete' : 'needs attention'}`, detail: rv.text, payload: { requirement_id: r.id, issues: !rv.ok } }
    const { data: row } = await a.from('agent_proposals').insert(prop).select('id,kind,payload').single()
    const { data: mode } = await a.from('agent_autonomy').select('mode').eq('kind', 'binder_review').maybeSingle()
    if (row && mode?.mode === 'auto' && !NEVER_AUTO.includes(row.kind)) {
      await runClaimed(a, row, 'Auto: ')
    }
    made++
  }
  return made
}

// Runs only after a person approves. Re-checks everything: the world may have changed since the proposal.
// Claim a pending proposal atomically (pending -> approved) BEFORE running it, so two requests can't both execute it.
export async function runClaimed(a: ReturnType<typeof admin>, p: { id: string; kind: string; payload: any }, prefix = '', by?: string): Promise<boolean> {
  const at = new Date().toISOString()
  const { data: got } = await a.from('agent_proposals').update({ status: 'approved', decided_at: at, ...(by ? { decided_by: by } : {}), result: 'Running…' }).eq('id', p.id).eq('status', 'pending').select('id')
  if (!got?.length) return false
  try { await a.from('agent_proposals').update({ result: prefix + (await execute(p, a)) }).eq('id', p.id); return true }
  catch (e) { await a.from('agent_proposals').update({ status: 'failed', result: (e as Error).message }).eq('id', p.id); return false } // only a step that really finished counts as done
}

export async function execute(p: { kind: string; payload: any }, a: Scoped): Promise<string> {
  if (p.kind === 'reassign_shift') {
    const { shift_id, staff_id } = p.payload ?? {}
    if (!shift_id || !staff_id) throw new Error('No caregiver was suggested for this visit. Use Open shifts.')
    const { data: s } = await a.from('shifts').select('starts_at,ends_at,staff_id').eq('id', shift_id).single()
    if (!s) throw new Error('Visit no longer exists')
    const { data: clash } = await a.from('shifts').select('id').eq('staff_id', staff_id).neq('id', shift_id).lt('starts_at', s.ends_at).gt('ends_at', s.starts_at).limit(1)
    if (clash?.length) throw new Error('That caregiver now has a clash')
    const { data: who } = await a.from('staff').select('active').eq('id', staff_id).maybeSingle()
    if (!who?.active) throw new Error('That caregiver is not active')
    const { data: lap } = await a.from('requirements').select('id').eq('assignee_id', staff_id).is('completed_on', null).lt('due_on', new Date().toISOString().slice(0, 10)).limit(1)
    if (lap?.length) throw new Error('That caregiver has an overdue credential or training')
    if (new Date(s.starts_at) < new Date()) { // a no-show is the very case to cover: allow only if nobody clocked in and the visit has not ended
      const { data: cin } = await a.from('time_entries').select('id').eq('shift_id', shift_id).limit(1)
      if (cin?.length) throw new Error('That visit already started')
      if (new Date(s.ends_at) < new Date()) throw new Error('That visit is already over')
    }
    const { data: upd, error } = await a.from('shifts').update({ staff_id }).eq('id', shift_id).select('id')
    if (error || !upd?.length) throw new Error('The visit was not updated')
    await a.from('undo_log').insert({ kind: 'shift_reassigned', shift_id, data: { from: s.staff_id, to: staff_id } })
    await notifyAssigned(a, shift_id, staff_id)
    return 'Visit reassigned and the caregiver told'
  }
  if (p.kind === 'attention') return 'Marked as handled'
  if (p.kind === 'balance_shift') {
    const r = await execute({ kind: 'reassign_shift', payload: p.payload }, a)
    const f = p.payload?.from_staff_id
    if (f) await a.from('messages').insert({ staff_id: f, subject: 'A visit was moved to another caregiver', body: 'One of your upcoming visits was moved to a caregiver who had no visits, to share the work. Check your schedule. Thank you.', from_office: true })
    return r
  }
  if (p.kind === 'fix_clockout') {
    const { entry_id, at } = p.payload ?? {}
    if (!entry_id || !at) throw new Error('Missing clock-out details')
    const { data: upd, error } = await a.from('time_entries').update({ clock_out: at, edit_reason: 'Closed at the scheduled end: AI proposal approved by a manager' }).eq('id', entry_id).is('clock_out', null).select('id')
    if (error || !upd?.length) throw new Error('The clock-out was not changed (already closed?)')
    return 'Clock-out recorded at the scheduled end'
  }
  if (p.kind === 'send_email') {
    const key = process.env.RESEND_API_KEY
    if (!key || !process.env.EMAIL_FROM) throw new Error('Email is not set up yet (RESEND_API_KEY and EMAIL_FROM, the agency sender)')
    const { to, subject, body } = p.payload ?? {}
    if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(to ?? '') || !subject || !body) throw new Error('Email is missing a recipient, subject or body')
    const r = await fetch('https://api.resend.com/emails', { method: 'POST', headers: { Authorization: `Bearer ${key}`, 'content-type': 'application/json' },
      body: JSON.stringify({ from: process.env.EMAIL_FROM, to, subject, text: body }) }) // plain text only: nothing in the draft can become markup
    if (!r.ok) throw new Error(`Email was not sent (${r.status})`)
    return `Email sent to ${to}`
  }
  if (p.kind === 'binder_review') {
    if (p.payload?.issues) { const { error } = await a.from('requirements').update({ label: 'yellow' }).eq('id', p.payload.requirement_id).eq('label', 'green'); if (error) throw new Error('The binder item was not updated') }
    if (p.payload?.staff_id) { const { error } = await a.from('messages').insert({ staff_id: p.payload.staff_id, subject: p.payload.subject, body: p.payload.body, from_office: true }); if (error) throw new Error('The reminder was not delivered'); return 'Reminder sent to the person responsible' }
    return p.payload?.issues ? 'Item moved to Needs attention' : 'Review recorded'
  }
  const { staff_id, subject, body } = p.payload ?? {}
  if (!staff_id) throw new Error('Missing recipient')
  const { error } = await a.from('messages').insert({ staff_id, subject, body, from_office: true })
  if (error) throw new Error('The message was not delivered')
  return 'Message sent to the caregiver’s inbox'
}

// Writes a plain-text draft from the owner's own instruction. The instruction is the only input; no records or outside text.
export async function polishEmail(instruction: string): Promise<string> {
  const prompt = `Write a short, polite, professional plain-text email body (under 120 words, no subject line, no links) for a home care agency owner, based only on this note. Sign off with just "Thank you".\n\nNote: ${instruction.slice(0, 600)}`
  try { const t = (await ai(prompt, prompt))?.text?.trim(); if (t && t.length < 1500 && !/https?:/.test(t)) return t } catch {}
  return instruction
}

// Plain-language header for the AI agent page. Built from counts, not by the AI: it is shown on every page view,
// and an AI call there added up to 45 seconds to the page and an uncapped cost per view for one reworded sentence.
export async function agentSummary(pending: number, kinds: Record<string, number>): Promise<string> {
  if (!pending) return 'All clear. Nothing is waiting for you.'
  const parts = [[kinds.reassign_shift, 'visit to cover', 'visits to cover'], [kinds.remind_note, 'missing note', 'missing notes'], [kinds.remind_credential, 'credential reminder', 'credential reminders']]
    .filter(([n]) => Number(n) > 0).map(([n, one, many]) => `${n} ${n === 1 ? one : many}`)
  return `${pending} suggestion${pending > 1 ? 's are' : ' is'} waiting for you${parts.length ? `, including ${parts.join(', ')}` : ''}.`
}


// Upload PDFs into a binder, then have Claude read them straight away. Caller checks the role. Max 3.8 MB per call (host body limit).
export async function intakePdfs(binder: number, files: File[]): Promise<{ saved: number; reviewed: number; dupes: number }> {
  const a = icc()
  let saved = 0, dupes = 0
  for (const f of files.slice(0, 5)) {
    if (!/\.pdf$/i.test(f.name) || !f.size || f.size > 3.8 * 1024 * 1024 || (await sniff(f)) !== 'application/pdf') continue
    const title = f.name.replace(/\.[^.]+$/, '')
    const { data: same } = await a.from('requirements').select('id').eq('binder_id', binder).ilike('title', title.replace(/[%_]/g, '\\$&')).limit(1) // same file name in the same binder = already filed
    if (same?.length) { dupes++; continue }
    const path = `${ICC_ORG}/${binder}/${randomUUID()}-${f.name.replace(/[^\w.-]/g, '_')}`
    const up = await a.storage.from('evidence').upload(path, f, { contentType: 'application/pdf' })
    if (up.error) throw new Error('Upload failed')
    const { error } = await a.from('requirements').insert({ binder_id: binder, title, kind: 'document', label: 'yellow', evidence_path: path })
    if (error) throw new Error('Could not file the document')
    saved++
  }
  return { saved, dupes, reviewed: saved && pdfReviewReady() ? await scanBinderPdfs(binder) : 0 }
}

// What the agent did in the last 24 hours, plus what still waits for a person. Plain text.
// Quiet by default: emails the owner only when something needs them (waiting for approval or failed) and the list has changed since the last email.
export async function alertIfNeeded(a: Scoped, org: string, force = false): Promise<string> { // force = the owner asked for it, so send even if nothing changed
  const { data } = await a.from('agent_proposals').select('id,title,status,result,payload').in('status', ['pending', 'failed']).order('at', { ascending: false }).limit(30)
  const { data: iss } = await a.from('agent_proposals').select('id,title,detail').eq('kind', 'binder_review').eq('payload->>issues', 'true').eq('status', 'approved').gte('at', new Date(Date.now() - 14 * 864e5).toISOString()).not('title', 'ilike', 'Binder 99%').limit(15)
  const docs = (iss ?? []) as any[] // documents the AI read and found problems in: the AI cannot sign or re-date them, so the owner gets the exact list
  const rows = (data ?? []) as any[], hash = [...rows, ...docs].map((r) => r.id).sort().join(',')
  const { data: last } = await a.from('settings').select('value').eq('key', 'alert_hash').maybeSingle()
  if (!force && String(last?.value ?? '') === hash) return 'no new alert'
  // At most two alert emails a day (morning and afternoon, Chicago), never overnight. A held-back change is sent in the next window.
  const ch = new Date().toLocaleString('en-CA', { timeZone: 'America/Chicago', hourCycle: 'h23', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit' }), hr = Number(ch.slice(-2))
  const slot = `${ch.slice(0, 10)}-${hr < 12 ? 'am' : 'pm'}`
  const { data: sent } = await a.from('settings').select('value').eq('key', 'alert_slot').maybeSingle()
  if (!force && (hr < 6 || hr >= 20 || String(sent?.value ?? '') === slot)) return 'held back (email limit)'
  await a.from('settings').upsert({ key: 'alert_hash', value: hash })
  const key = process.env.RESEND_API_KEY, to = await ownerEmail(a, org)
  if (!key || !to || !process.env.EMAIL_FROM) return 'no alert sent'
  if (!rows.length && !docs.length && !force) return 'no alert sent'
  const wait = rows.filter((r) => r.status === 'pending'), bad = rows.filter((r) => r.status === 'failed')
  const site = siteFrom(process.env, null) // the client's configured address; never a built-in one
  if (!site) return 'no alert sent (APP_URL is not set)'
  const { count: did } = await a.from('agent_proposals').select('id', { count: 'exact', head: true }).like('result', 'Auto:%').gte('decided_at', new Date(Date.now() - 864e5).toISOString())
  let intro = ''
  try { // the AI writes the opening paragraph like a personal assistant; it sees counts only, never names, paths or ids
    const op = `You are the senior personal assistant to the owner of a home care agency, writing the opening paragraph of a short email. Plain text, no markdown, at most 55 words, first person, calm, direct and professional. Say what I (your assistant) already handled on my own in the last 24 hours (${did ?? 0} actions), what needs the owner (${wait.length} decisions, ${docs.length} binder documents with problems that only a person can fix), and the single thing I recommend they do first. Never write page paths, web addresses, IDs or the word "slash". Do not invent facts, names or numbers.`
    const r = await ai(op, op)
    const t = r?.text?.trim() ?? ''
    if (t.length > 40 && t.length < 500 && !/<\/?[a-z]|\/|[0-9a-f]{8}-[0-9a-f]{4}/i.test(t)) intro = t
  } catch { /* the built-in opening is used */ }
  const { subject, text, html } = buildAlert({ intro, did: did ?? 0, wait, bad, docs, site, agency: (await brand(a)).agency })
  const r = await fetch('https://api.resend.com/emails', { method: 'POST', headers: { Authorization: `Bearer ${key}`, 'content-type': 'application/json' },
    body: JSON.stringify({ from: process.env.EMAIL_FROM, to, subject, text, html }) })
  if (r.ok && !force) await a.from('settings').upsert({ key: 'alert_slot', value: slot })
  return r.ok ? 'alert emailed' : `alert not sent (${r.status})`
}

export async function agentDigest(a: Scoped): Promise<string> {
  const since = new Date(Date.now() - 864e5).toISOString()
  const { data } = await a.from('agent_proposals').select('title,status,result,at').or(`at.gte.${since},status.eq.pending`).order('at', { ascending: false }).limit(60)
  const rows = (data ?? []) as any[]
  const done = rows.filter((r) => r.status === 'approved' && String(r.result ?? '').startsWith('Auto:'))
  const you = rows.filter((r) => r.status === 'approved' && !String(r.result ?? '').startsWith('Auto:'))
  const wait = rows.filter((r) => r.status === 'pending'), failed = rows.filter((r) => r.status === 'failed')
  const { data: inc } = await a.from('ai_notes').select('title,severity').eq('kind', 'incident').eq('status', 'open').order('at', { ascending: false }).limit(10)
  const incidents = (inc ?? []) as { title: string; severity: string }[] // the AI supervisor's open incidents (none while it is off)
  const list = (xs: any[], f: (r: any) => string) => xs.length ? xs.slice(0, 12).map((r) => `- ${f(r)}`).join('\n') : '- none'
  return `Here is what your AI assistant did in the last 24 hours.\n\nDone on its own (${done.length}):\n${list(done, (r) => `${r.title} — ${String(r.result).replace(/^Auto: /, '')}`)}\n\nApproved by you (${you.length}):\n${list(you, (r) => r.title)}\n\nWaiting for your approval (${wait.length}):\n${list(wait, (r) => r.title)}\n${failed.length ? `\nCould not finish (${failed.length}):\n${list(failed, (r) => `${r.title} — ${r.result}`)}\n` : ''}${incidents.length ? `\nOpen supervisor incidents (${incidents.length}):\n${list(incidents, (r) => `${r.severity === 'high' ? 'URGENT: ' : ''}${r.title}`)}\n` : ''}\nApprove or dismiss anything waiting at the AI agent page.`
}

export async function sendDigest(a: Scoped, org: string): Promise<string> {
  const key = process.env.RESEND_API_KEY, to = await ownerEmail(a, org)
  if (!key || !to || !process.env.EMAIL_FROM) return 'Digest not sent: RESEND_API_KEY, OWNER_EMAIL or EMAIL_FROM (the agency sender) is not set'
  const r = await fetch('https://api.resend.com/emails', { method: 'POST', headers: { Authorization: `Bearer ${key}`, 'content-type': 'application/json' },
    body: JSON.stringify({ from: process.env.EMAIL_FROM, to, subject: 'What your AI assistant did today', text: await agentDigest(a) }) })
  return r.ok ? `Digest emailed to ${to}` : r.status === 401 || r.status === 403 ? `Digest not sent: the email service rejected the key (${r.status}). In Resend create an API key with “Sending access”, put it in Vercel as RESEND_API_KEY and redeploy.` : `Digest not sent (${r.status})`
}
