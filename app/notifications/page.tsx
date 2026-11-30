import Link from 'next/link'
import { redirect } from 'next/navigation'
import { me, isManager } from '@/lib/db'

export const metadata = { title: 'Notifications' }

const when = (t: string) => new Date(t).toLocaleString('en-US', { timeZone: 'America/Chicago', month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' })

// One inbox for everything waiting on this person, plus what the AI did on its own.
export default async function Notifications() {
  const { sb, me: m } = await me()
  const mgr = isManager(m)
  const [mine, rn, ask, done, allEnded] = await Promise.all([
    sb.from('time_entries').select('id,clock_in,clients(full_name),service_notes(id)').eq('staff_id', m.id).not('clock_out', 'is', null).order('clock_in', { ascending: false }).limit(30),
    mgr ? sb.from('service_notes').select('id', { count: 'exact', head: true }).is('rn_reviewed_at', null) : { count: 0 },
    mgr ? sb.from('agent_proposals').select('id,title,detail,at').eq('status', 'pending').order('at', { ascending: false }).limit(20) : { data: [] },
    mgr ? sb.from('agent_proposals').select('id,title,result,decided_at,decided_by').in('status', ['approved', 'done']).order('decided_at', { ascending: false }).limit(10) : { data: [] },
    mgr ? sb.from('time_entries').select('id,clock_out,staff(full_name),clients(full_name),service_notes(id)').not('clock_out', 'is', null).gte('clock_out', new Date(Date.now() - 7 * 864e5).toISOString()).order('clock_out', { ascending: false }) : { data: [] },
  ])
  const one = (x: any) => (Array.isArray(x) ? x[0] : x)
  const team = ((allEnded.data ?? []) as any[]).filter((t) => !one(t.service_notes) && t.staff).slice(0, 20)
  const needNote = (mine.data ?? []).filter((t: any) => !(Array.isArray(t.service_notes) ? t.service_notes[0] : t.service_notes))
  const asks = (ask.data ?? []) as any[]
  const did = (done.data ?? []) as any[]
  const nothing = !needNote.length && !rn.count && !asks.length && !team.length
  return (
    <>
      <div className="page-head"><h1>Notifications</h1><p className="muted">What is waiting on you, and what the AI already handled.</p></div>
      {nothing && <p className="empty">You are all caught up. Nothing is waiting.</p>}
      {needNote.length > 0 && (
        <section className="card notif">
          <h2>Zova-Logs to finish <span className="pill warn">{needNote.length}</span></h2>
          <ul>{needNote.map((t: any) => <li key={t.id}><Link href="/notes">{(Array.isArray(t.clients) ? t.clients[0] : t.clients)?.full_name ?? 'Visit'}<small>{when(t.clock_in)}</small></Link></li>)}</ul>
        </section>
      )}
      {mgr && team.length > 0 && (
        <section className="card notif">
          <h2>Visits with no Zova-Log, whole team <span className="pill warn">{team.length}</span></h2>
          <p className="muted">The AI reminds caregivers automatically. You can also message one from “Ask AI”.</p>
          <ul>{team.map((t: any) => <li key={t.id}><Link href="/visits">{one(t.staff)?.full_name} · {one(t.clients)?.full_name ?? 'Visit'}<small>ended {when(t.clock_out)}</small></Link></li>)}</ul>
        </section>
      )}
      {!!rn.count && (
        <section className="card notif">
          <h2>Notes waiting for RN review <span className="pill warn">{rn.count}</span></h2>
          <p><Link href="/oversight">Open RN oversight</Link></p>
        </section>
      )}
      {asks.length > 0 && (
        <section className="card notif">
          <h2>AI is asking you to approve <span className="pill warn">{asks.length}</span></h2>
          <ul>{asks.map((p) => <li key={p.id}><Link href="/agent">{p.title}<small>{p.detail ?? when(p.at)}</small></Link></li>)}</ul>
        </section>
      )}
      {mgr && (
        <section className="card notif">
          <h2>Recently handled by the AI</h2>
          <ul>{did.map((p) => <li key={p.id}><Link href="/agent">{p.title}<small>{p.decided_by ? 'You approved' : 'Done automatically'} · {p.decided_at ? when(p.decided_at) : ''}{p.result ? ` · ${p.result}` : ''}</small></Link></li>)}
            {!did.length && <li className="muted">Nothing yet.</li>}</ul>
        </section>
      )}
    </>
  )
}
