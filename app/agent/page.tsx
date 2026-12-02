import { revalidatePath } from 'next/cache'
import { redirect } from 'next/navigation'
import Link from 'next/link'
import { Sparkles, ShieldCheck } from 'lucide-react'
import { mine, me, isManager, iccOnly } from '@/lib/db'
import { randomUUID } from 'node:crypto'
import { runAgent, runFullAudit, AUTO_OK, NEVER_AUTO, scanBinderPdfs, sendDigest, runClaimed, agentSummary, polishEmail } from '@/lib/agent'
import { runBriefing } from '@/lib/briefing'
import { UploadCard } from '@/components/UploadCard'
import { SelfTest } from '@/components/SelfTest'
import { logErr } from '@/lib/redact'
import { fl, unfl } from '@/lib/flash'
import { runSelfTest } from '@/lib/selftest'
import { SubmitButton } from '@/components/SubmitButton'
import { openrouterOn } from '@/lib/aiswitch'
import { pdfReviewReady } from '@/lib/pdfreview'
import { writeSummary, TIER2, runsAt } from '@/lib/supervisor'
import { saved } from '@/lib/saved'

export const metadata = { title: 'AI agent' }

const CT = (ms: number) => new Date(ms).toLocaleString('en-US', { timeZone: 'America/Chicago', weekday: 'short', hour: 'numeric', minute: '2-digit' })

export const maxDuration = 120

// The AI self-test reads a sample PDF through ICC's document-review consent, so it stays ICC's.
async function iccGuard() { await guard(); if (!(await iccOnly())) redirect(`/agent?err=${fl('The AI document self-test is not set up for your agency.')}`) }
async function guard() { const { me: m } = await me(); if (m.role !== 'owner' && m.role !== 'admin') throw new Error('Owner or admin only'); return m }

async function run() {
  'use server'
  await guard()
  let q = ''
  try { q = `n=${await runAgent(await mine())}` } catch (e) { logErr('agent run', e); q = `err=${fl('The agent could not finish this run. Try again in a few minutes.')}` }
  redirect(`/agent?${q}`)
}

async function audit() {
  'use server'
  const m = await guard(), a = await mine()
  let q = ''
  try { const msg = await runFullAudit(a, { org: m.org_id, pdf: true }); await runBriefing({ a, org: m.org_id, send: false }).catch(() => null); q = `msg=${fl(msg)}` } catch (e) { logErr('full audit', e); q = `err=${fl('The audit could not finish. Nothing was lost; try again in a few minutes.')}` }
  redirect(`/agent?${q}`)
}

async function selfTest() {
  'use server'
  await iccGuard()
  return runSelfTest()
}

async function digestNow() {
  'use server'
  const m = await guard()
  redirect(`/agent?msg=${fl(await sendDigest(await mine(), m.org_id).catch((e) => { logErr('digest', e); return 'The digest could not be sent. Try again later.' }))}`)
}

async function setMode(fd: FormData) {
  'use server'
  await guard()
  const kind = String(fd.get('kind'))
  if (!AUTO_OK.includes(kind) || NEVER_AUTO.includes(kind)) return
  // Upsert: only ICC had rows from the first migration, so an update changed nothing for every other agency.
  const { error } = await (await mine()).from('agent_autonomy').upsert({ kind, mode: fd.get('mode') === 'auto' ? 'auto' : 'ask' }, { onConflict: 'org_id,kind' })
  if (error) redirect(`/agent?err=${fl('The setting was not saved. Try again.')}`)
  revalidatePath('/agent')
}

async function autopilot() {
  'use server'
  await guard()
  const { error } = await (await mine()).from('agent_autonomy').upsert(AUTO_OK.filter((k) => !NEVER_AUTO.includes(k)).map((kind) => ({ kind, mode: 'auto' })), { onConflict: 'org_id,kind' })
  if (error) redirect(`/agent?err=${fl('Autopilot was not turned on. Try again.')}`)
  revalidatePath('/agent')
}

async function draft(fd: FormData) {
  'use server'
  await guard()
  const to = String(fd.get('to') ?? '').trim(), subject = String(fd.get('subject') ?? '').trim().slice(0, 200), note = String(fd.get('note') ?? '').trim().slice(0, 2000)
  if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(to) || !subject || !note) redirect(`/agent?err=${fl('Email needs a valid address, subject and message')}`)
  const body = fd.get('polish') ? await polishEmail(note) : note
  await saved((await mine()).from('agent_proposals').insert({ dedupe: `email:${randomUUID()}`, kind: 'send_email', title: `Email to ${to}: ${subject}`, detail: body, payload: { to, subject, body } }), 'agent_proposals insert')
  redirect('/agent?n=1')
}

// AI supervisor: off until the owner or an admin switches it on (the change is kept in the audit log).
async function setSupervisor(fd: FormData) {
  'use server'
  await guard()
  await saved((await mine()).from('settings').upsert({ key: 'supervisor', value: fd.get('on') === '1' ? 'on' : 'off' }), 'settings upsert')
  revalidatePath('/agent')
}

async function reviewed(fd: FormData) {
  'use server'
  const m = await guard()
  await saved((await mine()).from('ai_notes').update({ status: 'resolved', resolved_at: new Date().toISOString(), resolved_by: m.id, resolution: 'Reviewed by a person' }).eq('id', String(fd.get('id'))).eq('kind', 'incident').eq('status', 'open'), 'ai_notes update')
  revalidatePath('/agent')
}

async function summarizeNow() {
  'use server'
  await guard()
  let q = ''
  try { await writeSummary(await mine(), { ms: 40_000, dedupe: `manual:${new Date().toISOString().slice(0, 16)}` }); q = `msg=${fl('Summary written. It is at the top of the supervisor notes.')}` } catch (e) { logErr('supervisor summary', e); q = `err=${fl('The summary could not be written. Try again in a few minutes.')}` }
  redirect(`/agent?${q}`)
}

async function decide(fd: FormData) {
  'use server'
  const m = await guard()
  const a = (await mine()), id = String(fd.get('id'))
  const { data: p } = await a.from('agent_proposals').select('kind,payload,status').eq('id', id).single()
  if (!p || p.status !== 'pending') return
  const base = { decided_by: m.id, decided_at: new Date().toISOString() }
  if (fd.get('d') !== 'approve') await saved(a.from('agent_proposals').update({ ...base, status: 'rejected' }).eq('id', id), 'agent_proposals update')
  else await runClaimed(a, { id, ...p }, '', m.id)
  revalidatePath('/agent')
}

export default async function Agent({ searchParams }: { searchParams: Promise<{ n?: string; err?: string; msg?: string }> }) {
  const q = await searchParams, msg = unfl(q.msg), err = unfl(q.err)
  const { sb, me: m } = await me()
  if (!isManager(m)) redirect('/')
  const { data: binderList } = await sb.from('binders').select('id,number,title').order('number')
  const { data: modes } = await sb.from('agent_autonomy').select('kind,mode')
  const { data } = await sb.from('agent_proposals').select('id,at,kind,title,detail,payload,status,result').order('at', { ascending: false }).limit(60)
  const pending = (data ?? []).filter((p: any) => p.status === 'pending'), history = (data ?? []).filter((p: any) => p.status !== 'pending').slice(0, 15)
  const kinds: Record<string, number> = {}; pending.forEach((p: any) => { kinds[p.kind] = (kinds[p.kind] ?? 0) + 1 })
  const can = m.role === 'owner' || m.role === 'admin'
  const dayAgo = Date.now() - 864e5, handledToday = (data ?? []).filter((p: any) => p.status === 'approved' && String(p.result ?? '').startsWith('Auto:') && Date.parse(p.at) > dayAgo).length
  const AUTO_LIST = AUTO_OK.filter((k) => !NEVER_AUTO.includes(k)) // visits and email always wait for you
  const autoOn = AUTO_LIST.filter((k) => (modes ?? []).find((m: any) => m.kind === k)?.mode === 'auto').length
  // Supervisor (owner and admins only: its notes hold security incidents; the database enforces the same rule).
  const [{ data: sup }, { data: notes }] = can ? await Promise.all([sb.from('settings').select('value').eq('key', 'supervisor').maybeSingle(), sb.from('ai_notes').select('id,at,kind,severity,status,title,body,actor').order('at', { ascending: false }).limit(40)]) : [{ data: null }, { data: [] }]
  const supOn = sup?.value === 'on'
  const incidents = (notes ?? []).filter((n: any) => n.kind === 'incident' && n.status === 'open'), journal = (notes ?? []).filter((n: any) => n.kind !== 'incident').slice(0, 8)
  const ids = [...new Set(incidents.map((n: any) => n.actor).filter(Boolean))]
  const { data: who } = ids.length ? await sb.from('staff').select('id,full_name').in('id', ids) : { data: [] }
  const name = new Map((who ?? []).map((s: any) => [s.id, s.full_name]))
  // When a visit cover will run on its own (supervisor on): shown on the suggestion so a person can dismiss it first.
  const t2 = supOn ? pending.filter((p: any) => TIER2.includes(p.kind) && p.payload?.staff_id) : []
  const { data: starts } = t2.length ? await sb.from('shifts').select('id,starts_at').in('id', t2.map((p: any) => p.payload.shift_id)) : { data: [] }
  const when = new Map(t2.map((p: any) => [p.id, runsAt(p.at, (starts ?? []).find((s: any) => s.id === p.payload.shift_id)?.starts_at)]))
  return (
    <div className="stack">
      <header className="page-head"><div><h1>AI agent</h1><p>{await agentSummary(pending.length, kinds)}</p></div>
        {can && <div className="btn-row"><form action={audit}><SubmitButton busy="Auditing everything… up to 60 s"><Sparkles size={15} aria-hidden /> Run full audit now</SubmitButton></form>
          <form action={digestNow}><SubmitButton className="ghost" busy="Sending…">Email me today’s report</SubmitButton></form></div>}</header>
      <div className="chips"><span className={`chip ${pending.length ? 'warn' : 'ok'}`}><b>{pending.length}</b> need you</span><span className="chip ok"><b>{handledToday}</b> handled by the AI today</span><span className="chip"><b>{autoOn}/{AUTO_LIST.length}</b> on autopilot</span></div>
      {msg && <p role="status" className="flash ok">{msg}</p>}
      {err && <p role="alert" className="flash bad">{err}</p>}
      {q.n !== undefined && !err && <p role="status" className="flash ok">Agent finished: {q.n} new finding(s). Newest are at the top of the list below (or already handled, if set to automatic).</p>}
      {can && <section className="panel" aria-labelledby="sup-h">
        <div className="panel-head"><h2 id="sup-h" style={{ display: 'flex', alignItems: 'center', gap: 8 }}><ShieldCheck size={18} aria-hidden /> AI supervisor</h2><span className={`pill ${supOn ? 'ok' : 'mute'}`}>{supOn ? 'On' : 'Off'}</span></div>
        <div className="panel-body stack">
          <p className="muted">{supOn
            ? 'Watching your agency every 15 minutes: it writes an activity note each hour and a summary each evening, opens incidents when something looks wrong, and acts within the limits below. Urgent incidents are emailed to the owner and admins.'
            : 'Off. When on, it watches activity every 15 minutes, keeps notes, opens incidents when something looks wrong, fixes what it safely can and emails the owner and admins about anything urgent.'}</p>
          <div className="btn-row">
            <form action={setSupervisor}><input type="hidden" name="on" value={supOn ? '0' : '1'} /><button className={supOn ? 'ghost sm' : 'sm'}>{supOn ? 'Turn the supervisor off' : 'Turn the supervisor on'}</button></form>
            {supOn && <form action={summarizeNow}><SubmitButton className="ghost sm" busy="Writing the summary…">Summarize now</SubmitButton></form>}
          </div>
          <details className="tl-more"><summary>What it may do on its own</summary><ul className="say-list">
            <li><strong>At once:</strong> reminders to staff (Zova-Logs, clock-outs, training and credentials) and flagging binder items that need attention; a failed reminder is retried once.</li>
            <li><strong>After a waiting period you can use to dismiss it:</strong> covering an open or missed visit with a free, active caregiver, after 1 hour (15 minutes when the visit starts within 2 hours). Every check is repeated just before, and the move can still be undone on Coverage.</li>
            <li><strong>Never on its own:</strong> clock-in/out times, emails, billing and money, clinical records, staff access, and anything sent to families. Those always wait for you here.</li>
            <li><strong>Privacy:</strong> it reads only who did what and when, never what a record says. The AI model receives counts only, never names or client details.</li>
          </ul></details>
          {supOn && <div>
            <h3 style={{ fontSize: '1rem', margin: '4px 0 8px' }}>Open incidents</h3>
            {incidents.length ? <ul className="need">{incidents.map((n: any) => (
              <li key={n.id}><span className={`pill ${n.severity === 'high' ? 'bad' : 'warn'}`}>{n.severity === 'high' ? 'Urgent' : 'Check'}</span>
                <div className="grow"><strong>{n.title}</strong><span className="sub">{n.body}{n.actor ? ` Person: ${name.get(n.actor) ?? 'a former staff member'}.` : ''} Found {CT(Date.parse(n.at))}.</span></div>
                <form action={reviewed}><input type="hidden" name="id" value={n.id} /><button className="ghost sm" aria-label={`Mark reviewed: ${n.title}`}>Mark reviewed</button></form></li>))}</ul>
              : <p className="muted">None. Nothing unusual found.</p>}
            <h3 style={{ fontSize: '1rem', margin: '16px 0 8px' }}>Notes</h3>
            {journal.length ? <ul className="rows">{journal.map((n: any) => (
              <li key={n.id}><div className="row"><span className="grow"><strong>{n.title}</strong><span className="sub" style={{ whiteSpace: 'pre-wrap' }}>{n.body}</span></span><span className="when">{CT(Date.parse(n.at))}</span></div></li>))}</ul>
              : <p className="muted">The first note appears within the hour.</p>}
          </div>}
        </div>
      </section>}
      {can && <details className="panel fold"><summary><h2>Autopilot</h2><span className="muted">{autoOn} of {AUTO_LIST.length} actions run on their own</span></summary><div className="panel-body stack">
        <form action={autopilot} className="btn-row"><button className="sm">Turn everything on</button><span className="muted">Moving a clock-out time always waits for a person.</span></form>
        <div className="auto-grid">{AUTO_LIST.map((k) => { const mode = (modes ?? []).find((m: any) => m.kind === k)?.mode ?? 'ask'; const label = { remind_note: 'Remind caregivers to finish Zova-Logs', remind_credential: 'Remind staff about training and credentials due', remind_clockout: 'Remind caregivers to clock out', binder_review: 'Flag binder problems the AI finds (marks the item Needs attention)', reassign_shift: 'Cover open shifts with a free, active caregiver (checks clashes first)', balance_shift: 'Give a caregiver with no visits a share of the work (moves one visit, checks clashes first)', send_email: 'Send emails you queued (first-time recipients still ask you)' }[k]
          return <form key={k} action={setMode} className="auto-row"><input type="hidden" name="kind" value={k} /><span className="grow">{label}</span>
            <select name="mode" defaultValue={mode} aria-label={label}><option value="ask">Ask me</option><option value="auto">Automatic</option></select><button className="ghost sm">Save</button></form> })}</div></div></details>}
      {can && <details className="panel fold"><summary><h2>Tools</h2><span className="muted">Self-test, upload a PDF for review, draft an email</span></summary><div className="panel-body stack">
        <p className="muted">Scanning sends the PDF to {openrouterOn() ? 'OpenRouter' : 'Anthropic’s API'}. Use only files with no client information until a business associate agreement is signed.</p>
        <SelfTest run={selfTest} />
        <UploadCard title="Upload a PDF for the AI to review" hint="Filed into the binder, then read by the AI. PDF only, up to 25 MB each.">
          <label>Binder<select name="binder" required>{(binderList ?? []).map((b: any) => <option key={b.id} value={b.id}>Binder {b.number}: {b.title}</option>)}</select></label></UploadCard>
        <form action={draft} className="stack"><h3>Draft an email</h3><label>To<input type="email" name="to" required /></label><label>Subject<input name="subject" required maxLength={200} /></label>
          <label>Message<textarea name="note" rows={3} required maxLength={2000} /></label>
          <label className="row"><input type="checkbox" name="polish" defaultChecked /> Let the AI polish the wording</label>
          <p className="muted">It waits below for your approval. Don’t include client information.</p><button>Create draft</button></form></div></details>}
      <section className="panel"><div className="panel-head"><h2>Needs you</h2><span className="meta">{pending.length} open</span></div>
        {pending.length ? <ul className="need">{pending.map((p: any) => (
          <li key={p.id}><div className="grow"><strong>{p.title}</strong><span className="sub" style={{ whiteSpace: 'pre-wrap' }}>{p.detail}</span>{when.has(p.id) && <span className="sub"><strong>The supervisor does this on its own {when.get(p.id)! <= Date.now() ? 'on its next check' : `at ${CT(when.get(p.id)!)}`} unless you dismiss it.</strong></span>}</div>
            {can ? <form action={decide} className="btn-row"><input type="hidden" name="id" value={p.id} />
              {p.kind === 'attention' && p.payload?.link && <Link href={String(p.payload.link)} className="btn sm">Fix it</Link>}
              <button className="sm" name="d" value="approve" disabled={p.kind === 'reassign_shift' && !p.payload?.staff_id}>{p.kind === 'attention' ? 'Handled' : p.kind === 'reassign_shift' || p.kind === 'balance_shift' ? 'Reassign' : p.kind === 'binder_review' ? 'Accept' : 'Approve'}</button>
              <button className="ghost sm" name="d" value="reject" aria-label={`Dismiss: ${p.title}`}>Dismiss</button></form> : <span className="muted">Waiting for the owner or an admin.</span>}</li>
        ))}</ul> : <p className="empty" style={{ padding: '4px 20px 20px' }}>All clear. I check coverage, Zova-Logs, credentials, care plans, authorizations, billing and RN reviews on my own.</p>}</section>
      {history.length > 0 && <section className="panel"><div className="panel-head"><h2>Recent decisions</h2></div><div className="panel-body"><ul className="rows">{history.map((p: any) => (
        <li key={p.id}><div className="row"><span className="grow">{p.title}<span className="sub">{p.result ?? (p.status === 'rejected' ? 'Dismissed' : '')}</span></span><span className={`pill ${p.status === 'approved' ? 'ok' : p.status === 'failed' ? 'warn' : ''}`}>{p.status === 'approved' ? 'Done' : p.status === 'failed' ? 'Failed' : 'Dismissed'}</span></div></li>))}</ul></div></section>}
    </div>
  )
}
