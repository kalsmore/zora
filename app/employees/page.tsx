import { redirect } from 'next/navigation'
import Link from 'next/link'
import { me, isManager } from '@/lib/db'
import { initials } from '@/lib/ops'

export const metadata = { title: 'Employees' }

const ROLE: Record<string, string> = { owner: 'Owner', admin: 'Admin', office: 'Office', rn: 'Registered nurse', contractor: 'Contractor' }

export default async function Employees({ searchParams }: { searchParams: Promise<{ q?: string }> }) {
  const q = ((await searchParams).q ?? '').trim().toLowerCase().slice(0, 60)
  const { sb, me: m } = await me()
  if (!isManager(m)) redirect('/')
  const [{ data: staff }, { data: shifts }] = await Promise.all([
    sb.from('staff').select('id,full_name,email,role,hire_date,active,sms_consent_at').order('full_name'),
    sb.from('shifts').select('staff_id').gte('starts_at', new Date(Date.now() - 30 * 864e5).toISOString()).lte('starts_at', new Date().toISOString()),
  ])
  const n = new Map<string, number>(); (shifts ?? []).forEach((s: any) => n.set(s.staff_id, (n.get(s.staff_id) ?? 0) + 1))
  const max = Math.max(1, ...n.values())
  const rows = (staff ?? []).filter((s: any) => !q || `${s.full_name} ${s.email ?? ''}`.toLowerCase().includes(q))
  return (
    <div className="stack">
      <header className="page-head"><div><h1>Employees</h1><p>Directory with status, role and recent workload. Invites and access live in <Link href="/team">Account management</Link>.</p></div></header>
      <form className="toolbar" action="/employees"><input type="search" name="q" defaultValue={q} placeholder="Search employees" aria-label="Search employees" /><button className="ghost">Search</button><span className="muted num">{rows.length} people</span></form>
      <div className="table-wrap"><table><thead><tr><th>Employee</th><th>Status</th><th>Role</th><th>Hired</th><th>30-day visits</th><th>Text alerts</th></tr></thead>
        <tbody>{rows.map((s: any) => <tr key={s.id}>
          <td><div className="who"><span className="avatar">{initials(s.full_name)}</span><span>{s.full_name}<small>{s.email}</small></span></div></td>
          <td><span className={`pill ${s.active ? 'ok' : 'mute'}`}>{s.active ? 'active' : 'inactive'}</span></td><td>{ROLE[s.role] ?? s.role}</td><td className="num">{s.hire_date ?? '—'}</td>
          <td className="num">{n.get(s.id) ?? 0}<span className="bar"><i style={{ width: `${((n.get(s.id) ?? 0) / max) * 100}%` }} /></span></td>
          <td>{s.sms_consent_at ? <span className="pill ok">Opted in</span> : <span className="pill mute">Not yet</span>}</td></tr>)}</tbody></table></div>
    </div>
  )
}
