import { revalidatePath } from 'next/cache'
import { redirect } from 'next/navigation'
import { mine, me, isManager } from '@/lib/db'
import { chicagoToISO, day } from '@/lib/readiness'
import { complianceScan, clinicalReview, draftInvoices } from '@/lib/workflows'

export const metadata = { title: 'AI assistant activity' }

async function run(fd: FormData) {
  'use server'
  const { sb, me: m } = await me()
  if (m.role !== 'owner' && m.role !== 'admin') return
  const k = String(fd.get('k'))
  const a = await mine() // the caller's own agency
  if (k === 'scan') await complianceScan(sb, a); else if (k === 'clinical') await clinicalReview(sb, a); else if (k === 'invoices') await draftInvoices(a)
  revalidatePath('/ai')
}

export default async function BehindTheScenes() {
  const { sb, me: m } = await me()
  if (!isManager(m)) redirect('/')
  const since = chicagoToISO(`${day(new Date())}T00:00`)
  const [{ data: acts }, briefs, chats] = await Promise.all([
    sb.from('ai_actions').select('id,at,kind,summary,needs_you').order('at', { ascending: false }).limit(30),
    (await mine()).from('ai_trace').select('id', { count: 'exact', head: true }).gte('at', since),
    (await mine()).from('chat_log').select('id', { count: 'exact', head: true }).gte('at', since),
  ])
  const waiting = (acts ?? []).filter((a) => a.needs_you).length
  const canRun = m.role === 'owner' || m.role === 'admin'
  return (
    <div className="stack">
      <header className="page-head"><div><h1>Behind the Scenes</h1><p>What the assistant actually did. It reads and drafts; people approve. {waiting} waiting on you.</p></div></header>
      {canRun && <section className="panel"><div className="panel-head"><h2>Run a check</h2></div><div className="panel-body">
        <form action={run} className="btn-row">
          <button name="k" value="scan">Compliance scan</button><button name="k" value="clinical" className="ghost">Clinical review</button><button name="k" value="invoices" className="ghost">Draft invoices</button>
        </form></div></section>}
      <section className="panel"><div className="panel-head"><h2>Activity</h2><span className="meta num">AI used today: {briefs.count ?? 0} briefing, {chats.count ?? 0} chat</span></div><div className="panel-body">
        <ul className="rows">{(acts ?? []).map((a) => (
          <li key={a.id}><div className="row"><i className={`dotc ${a.needs_you ? 'yellow' : 'green'}`} aria-hidden /><span className="grow"><strong>{a.kind}</strong><span className="sub">{a.summary}</span></span><span className="muted">{new Date(a.at).toLocaleString('en-US', { timeZone: 'America/Chicago', month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' })}</span></div></li>
        ))}</ul>
        {!acts?.length && <p className="empty">No activity yet. Run a check above, or report a call-off from Scheduling.</p>}
      </div></section>
    </div>
  )
}
