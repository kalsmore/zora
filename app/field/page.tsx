import Link from 'next/link'
import { revalidatePath } from 'next/cache'
import { redirect } from 'next/navigation'
import { fl, unfl } from '@/lib/flash'
import { Home, CalendarDays, MessageSquare, MoreHorizontal, TriangleAlert, CheckCircle2 } from 'lucide-react'
import { me, isManager, mine } from '@/lib/db'
import { WeekStrip, Updates } from '@/components/HomeCards'
import { dkey, dlabel, tm, initials } from '@/lib/ops'
import { day, signedOff } from '@/lib/readiness'
import { must } from '@/lib/act'
import { Flash } from '@/components/Flash'

export const metadata = { title: 'Today' }

async function send(fd: FormData) {
  'use server'
  const { me: m } = await me()
  const body = String(fd.get('body') ?? '').trim().slice(0, 2000)
  if (!body || isManager(m)) return
  must(await (await mine()).from('messages').insert({ staff_id: m.id, subject: 'Message to the office', body }), '/field', 'Your message was not sent. Try again.')
  revalidatePath('/field')
}

// Read & sign an assigned policy or signature item. The database only lets you sign your own items.
async function sign(fd: FormData) {
  'use server'
  const { sb, me: m } = await me()
  if (isManager(m)) return
  const rid = String(fd.get('id') ?? '')
  const { error } = await sb.rpc('sign_requirement', { rid })
  // The database signs nothing it should not (someone else's item, wrong kind), so check it really saved.
  const { data: r } = error ? { data: null } : await sb.from('requirements').select('completed_on').eq('id', rid).maybeSingle()
  revalidatePath('/field')
  redirect(`/field?msg=${fl(!error && !!r?.completed_on && r.completed_on >= day(new Date()) ? 'Signed. Thank you.' : 'That item was not signed. Try again, or message the office.')}`)
}

const TABS = [['today', 'Today', Home], ['schedule', 'Schedule', CalendarDays], ['messages', 'Messages', MessageSquare], ['more', 'More', MoreHorizontal]] as const

export default async function Field({ searchParams }: { searchParams: Promise<{ tab?: string; msg?: string; err?: string; ok?: string }> }) {
  const sp = await searchParams, want = sp.tab, flash = unfl(sp.msg)
  const tab = TABS.find((t) => t[0] === want)?.[0] ?? 'today'
  const { sb, me: m } = await me()
  const preview = isManager(m)
  const now = new Date().toISOString(), today = day(new Date()) // Chicago date
  // A manager previews the app as the first contractor who has an upcoming visit.
  let who = { id: m.id, name: m.full_name, role: 'Caregiver' }
  if (preview) {
    const { data: up } = await sb.from('shifts').select('staff_id,staff(full_name,role)').gte('ends_at', now).order('starts_at').limit(40)
    const c: any = (up ?? []).find((x: any) => (Array.isArray(x.staff) ? x.staff[0] : x.staff)?.role === 'contractor')
    if (c) { const s = Array.isArray(c.staff) ? c.staff[0] : c.staff; who = { id: c.staff_id, name: s.full_name, role: 'Caregiver' } }
  }
  const { data: shifts } = await sb.from('shifts').select('id,client_id,starts_at,ends_at,clients(full_name,service_type,care_plan,care_plan_approved_at,address,phone)').eq('staff_id', who.id).gte('ends_at', now).order('starts_at').limit(20)
  const next: any = shifts?.[0]
  const client: any = next ? (Array.isArray(next.clients) ? next.clients[0] : next.clients) : null
  let entry: any = null, followUps = 0
  if (next) {
    const [{ data: e }, { count }] = await Promise.all([
      sb.from('time_entries').select('id,clock_in,clock_out,service_notes(id)').eq('shift_id', next.id).maybeSingle(),
      sb.from('tlogs').select('id', { count: 'exact', head: true }).eq('client_id', next.client_id).is('reviewed_at', null),
    ])
    entry = e; followUps = count ?? 0
  }
  const hasNote = !!(entry && (Array.isArray(entry.service_notes) ? entry.service_notes[0] : entry.service_notes))
  const inn = !!entry, out = !!entry?.clock_out
  const steps: [string, string, string][] = [
    ['1. Published shift', 'Done', 'Assigned to you and published by the office'],
    ['2. Clock in / out', out ? 'Done' : inn ? 'In progress' : 'Next', out ? 'Visit time recorded' : inn ? 'Clock out when you leave' : 'Clock in when you arrive'],
    ['3. Zova-Log', hasNote ? 'Done' : out ? 'Next' : 'After clock-in', 'Clock-out never waits for the note'],
    ['4. Review my time', out ? 'Available' : 'After clock-out', 'Available once you clock out'],
  ]
  const { data: ups } = tab === 'today' ? await sb.from('announcements').select('id,title,body,created_at').order('created_at', { ascending: false }).limit(3) : { data: [] as any[] }
  const { data: todo } = tab === 'today' ? await sb.from('requirements').select('id,title,kind,due_on,completed_on').eq('assignee_id', who.id).order('due_on') : { data: [] as any[] }
  const { data: msgs } = tab === 'messages' ? await sb.from('messages').select('id,body,from_office,created_at').eq('staff_id', who.id).order('created_at') : { data: [] as any[] }
  const top = { target: '_top' as const }
  return (
    <div className="fld">
      <header className="fld-top"><span className="fld-brand"><img className="brand-mark" src="/brand/zovavera-rounded-512.png" alt="" width={28} height={28} />ZovaVera</span>
        <span className="fld-user"><span className="avatar" aria-hidden>{initials(who.name)}</span><span>{who.name}<small>{who.role}</small></span></span></header>
      <main className="fld-main">
        <Flash q={sp} />
        {flash && <p role="status" className="status green lg">{flash}</p>}
        {tab === 'today' && (next ? <>
          <section className="fld-hero"><small>{dlabel(dkey(next.starts_at))} · {tm(next.starts_at)}–{tm(next.ends_at)}</small><h1>{client?.full_name}</h1><p>{client?.service_type ?? 'Visit'}</p></section>
          <div className="fld-steps">{steps.map(([t, s, d]) => <div key={t} className="fld-step"><b>{t}</b><span className={s === 'Next' || s === 'In progress' ? 'now' : s === 'Done' ? 'done' : ''}>{s}</span><small>{d}</small></div>)}</div>
          <div className="fld-actions">
            {!inn && <Link href="/clock" {...top} className="fld-btn">Clock in</Link>}
            {inn && !out && <Link href="/clock" {...top} className="fld-btn">Clock out</Link>}
            {out && !hasNote && <Link href="/notes" {...top} className="fld-btn">Write Zova-Log</Link>}
          </div>
          <section className="fld-card"><div className="fld-card-h"><h2>Before you arrive</h2>{client?.care_plan_approved_at ? <span className="pill ok"><CheckCircle2 size={12} aria-hidden /> Care plan approved</span> : <span className="pill warn"><TriangleAlert size={12} aria-hidden /> Review required</span>}</div>
            <details><summary>Know this person</summary><p>{client?.full_name}<br />{client?.service_type ?? 'Service not set'}</p></details>
            <details><summary>Today’s approved care</summary><p>{client?.care_plan || 'No care plan on file yet. Ask the office before you start.'}</p></details>
            <details><summary>Open follow-up{followUps > 0 ? ` (${followUps})` : ''}</summary><p>{followUps > 0 ? `${followUps} incident log${followUps > 1 ? 's' : ''} for this client still waiting on nurse review.` : 'Nothing open for this client.'}</p></details>
            <details><summary>Arrival and contacts</summary><p>{client?.address ?? 'No address on file.'}{client?.phone && <><br />Client phone: {client.phone}</>}</p></details>
          </section></> : <section className="fld-card"><h2>No upcoming visits</h2><p className="muted">Your schedule appears here as soon as the office publishes a shift.</p></section>)}
        {tab === 'today' && <div className="fld-extra"><WeekStrip own href="/field?tab=schedule" shifts={(shifts ?? []).filter((x: any) => Date.parse(x.starts_at) < Date.now() + 7 * 864e5)} /><Updates items={ups ?? []} /></div>}
        {tab === 'today' && !!todo?.length && <section className="fld-card"><h2>My training &amp; signatures</h2><ul className="rows">
          {todo.map((r: any) => { const done = signedOff(r, today); return <li key={r.id}><div className="row"><span className="grow">{r.title}<span className="sub">{done ? `Done ${r.completed_on}` : r.due_on ? `Due ${r.due_on}` : 'No due date'}</span></span>
            {done ? <span className="pill ok"><CheckCircle2 size={12} aria-hidden /> Done</span>
              : (r.kind === 'signature' || r.kind === 'policy') && !preview ? <form action={sign}><input type="hidden" name="id" value={r.id} /><button className="sm">Read &amp; sign</button></form>
              : <span className="pill warn">{r.kind === 'training' ? 'Training due' : 'To do'}</span>}</div></li> })}
        </ul></section>}
        {tab === 'schedule' && <section className="fld-card"><h2>My schedule</h2>{shifts?.length ? <ul className="rows">{shifts.map((s: any) => { const c: any = Array.isArray(s.clients) ? s.clients[0] : s.clients; return <li key={s.id}><div className="row"><span className="when">{dlabel(dkey(s.starts_at))}<br />{tm(s.starts_at)}</span><span className="grow">{c?.full_name}<span className="sub">{c?.service_type}</span></span></div></li> })}</ul> : <p className="muted">Nothing scheduled.</p>}</section>}
        {tab === 'messages' && <section className="fld-card"><h2>Messages</h2>
          {(msgs ?? []).map((x: any) => <div key={x.id} className={`bubble${x.from_office ? '' : ' me'}`}>{x.body}<small>{x.from_office ? 'Office' : 'You'} · {new Date(x.created_at).toLocaleString('en-US', { timeZone: 'America/Chicago', month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' })}</small></div>)}
          {!msgs?.length && <p className="muted">No messages yet.</p>}
          {preview ? <p className="muted" style={{ marginTop: 12 }}>Preview only: sending is turned off.</p> : <form action={send} className="row" style={{ marginTop: 12 }}><input name="body" className="grow" placeholder="Message the office" aria-label="Message the office" required maxLength={2000} /><button>Send</button></form>}
          <p className="muted" style={{ marginTop: 10 }}>Not for emergencies. Call 911.</p></section>}
        {tab === 'more' && <section className="fld-card"><h2>More</h2><ul className="rows">
          <li><Link className="row" href="/tlogs" {...top}>Zova-Logs</Link></li><li><Link className="row" href="/tlogs/new" {...top}>Write a Zova-Log</Link></li>
          <li><Link className="row" href="/clock" {...top}>Clock in / out</Link></li><li><Link className="row" href="/my-time" {...top}>My time</Link></li><li><Link className="row" href="/open-shifts" {...top}>Open shifts</Link></li><li><Link className="row" href="/profile" {...top}>Text alerts</Link></li>
          <li><form action="/auth/logout" method="post" target="_top"><button className="row link" style={{ width: '100%', textAlign: 'left' }}>Sign out</button></form></li></ul></section>}
      </main>
      <nav className="fld-tabs" aria-label="Field app">{TABS.map(([k, l, Icon]) => <Link key={k} href={`/field?tab=${k}`} aria-current={tab === k ? 'page' : undefined}><Icon size={22} aria-hidden /><span>{l}</span></Link>)}</nav>
    </div>
  )
}
