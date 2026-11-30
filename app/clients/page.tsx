import { redirect } from 'next/navigation'
import Link from 'next/link'
import { me, isManager } from '@/lib/db'
import { day } from '@/lib/readiness'

export const metadata = { title: 'Clients & care plans' }

export default async function Clients({ searchParams }: { searchParams: Promise<{ q?: string }> }) {
  const q = ((await searchParams).q ?? '').trim().toLowerCase().slice(0, 60)
  const { sb, me: m } = await me()
  if (!isManager(m)) redirect('/')
  const since = new Date(Date.now() - 30 * 864e5).toISOString()
  const [{ data: clients }, { data: shifts }] = await Promise.all([
    sb.from('clients').select('id,full_name,service_type,ma_id,next_review_on,care_plan,care_plan_approved_at').eq('active', true).order('full_name'),
    sb.from('shifts').select('client_id,starts_at,staff(full_name)').gte('starts_at', since).lte('starts_at', new Date().toISOString()),
  ])
  const by = new Map<string, { n: number; team: Set<string> }>()
  ;(shifts ?? []).forEach((s: any) => { const e = by.get(s.client_id) ?? { n: 0, team: new Set() }; e.n++; if (s.staff?.full_name) e.team.add(s.staff.full_name); by.set(s.client_id, e) })
  const today = day(new Date()), soon = day(new Date(Date.now() + 30 * 864e5))
  const rows = (clients ?? []).filter((c: any) => !q || `${c.full_name} ${c.service_type ?? ''}`.toLowerCase().includes(q))
  return (
    <div className="stack">
      <header className="page-head"><div><h1>Clients &amp; care plans</h1><p>Care plan status, review dates and the people on each client’s team. Edit details under <Link href="/people">People</Link>.</p></div></header>
      <form className="toolbar" action="/clients"><input type="search" name="q" defaultValue={q} placeholder="Search clients" aria-label="Search clients" /><button className="ghost">Search</button><span className="muted num">{rows.length} clients</span></form>
      <div className="table-wrap"><table><thead><tr><th>Client</th><th>Service</th><th>Care team</th><th>30-day visits</th><th>Care plan</th><th>Next review</th></tr></thead>
        <tbody>{rows.map((c: any) => { const e = by.get(c.id); const due = c.next_review_on as string | null
          return <tr key={c.id}><td><b>{c.full_name}</b>{c.ma_id && <><br /><span className="muted num">{c.ma_id}</span></>}</td><td>{c.service_type ?? '—'}</td>
            <td>{e ? [...e.team].slice(0, 2).join(', ') + (e.team.size > 2 ? ` +${e.team.size - 2}` : '') : '—'}</td><td className="num">{e?.n ?? 0}</td>
            <td>{!c.care_plan ? <span className="pill mute">No plan</span> : c.care_plan_approved_at ? <span className="pill ok">Approved</span> : <span className="pill warn">Needs RN approval</span>}</td>
            <td>{due ? <span className={`pill ${due < today ? 'bad' : due <= soon ? 'warn' : 'ok'}`}>{due}</span> : '—'}</td></tr> })}</tbody></table></div>
    </div>
  )
}
