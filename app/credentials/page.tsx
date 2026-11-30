import { redirect } from 'next/navigation'
import Link from 'next/link'
import { me, isManager } from '@/lib/db'
import { status, day } from '@/lib/readiness'
import { initials } from '@/lib/ops'

export const metadata = { title: 'Credentials & training' }

export default async function Credentials() {
  const { sb, me: m } = await me()
  if (!isManager(m)) redirect('/')
  const [{ data: staff }, { data: reqs }] = await Promise.all([
    sb.from('staff').select('id,full_name,role').eq('active', true).order('full_name'),
    sb.from('requirements').select('id,title,kind,assignee_id,completed_on,due_on').not('assignee_id', 'is', null),
  ])
  const by = new Map<string, any[]>(); (reqs ?? []).forEach((r: any) => by.set(r.assignee_id, [...(by.get(r.assignee_id) ?? []), r]))
  const all = (reqs ?? []).map((r: any) => ({ r, s: status(r) }))
  const in60 = day(new Date(Date.now() + 60 * 864e5)), today = day(new Date())
  const expiring = all.filter(({ r }) => r.completed_on && r.due_on && r.due_on >= today && r.due_on <= in60).length
  const missing = all.filter(({ s }) => s.label === 'Missing').length, overdue = all.filter(({ s }) => s.label === 'Overdue').length
  const tone = { green: 'ok', yellow: 'warn', red: 'bad' } as const
  return (
    <div className="stack">
      <header className="page-head"><div><h1>Credentials &amp; training</h1><p>Training, certifications and documents assigned to each person. Add or assign them in the <Link href="/binders">binders</Link>.</p></div></header>
      <div className="tiles">
        <div className="tile"><b>{expiring}</b><span>expiring within 60 days</span></div>
        <div className="tile"><b>{overdue}</b><span>overdue</span></div>
        <div className="tile"><b>{missing}</b><span>not yet completed</span></div>
      </div>
      <div className="table-wrap"><table><thead><tr><th>Employee</th><th>Assigned items</th></tr></thead>
        <tbody>{(staff ?? []).map((p: any) => { const list = by.get(p.id) ?? []
          return <tr key={p.id}><td><div className="who"><span className="avatar">{initials(p.full_name)}</span><span>{p.full_name}<small>{p.role}</small></span></div></td>
            <td>{list.length ? list.map((r) => { const s = status(r); return <div key={r.id} style={{ marginBottom: 4 }}><span className={`pill ${tone[s.color]}`}>{s.label}</span> {r.title}{r.due_on && <span className="muted num"> · due {r.due_on}</span>}</div> }) : <span className="muted">Nothing assigned</span>}</td></tr> })}</tbody></table></div>
    </div>
  )
}
