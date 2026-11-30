import Link from 'next/link'
import { me } from '@/lib/db'
import { dkey, dlabel, tm, entriesFor, visitState, VLABEL, VTONE, type VState } from '@/lib/ops'

export const metadata = { title: 'Visits' }

const RANGES: [string, string, number][] = [['today', 'Today', 0], ['7', '7 days', 7], ['30', '30 days', 30]]
const STATES: VState[] = ['missed', 'upcoming', 'active', 'done']

export default async function Visits({ searchParams }: { searchParams: Promise<{ r?: string; s?: string; q?: string }> }) {
  const sp = await searchParams
  const r = RANGES.find((x) => x[0] === sp.r) ?? RANGES[1], q = (sp.q ?? '').trim().toLowerCase().slice(0, 60)
  const { sb } = await me()
  const today = new Date().toLocaleDateString('en-CA', { timeZone: 'America/Chicago' })
  const day0 = new Date(Date.parse(today + 'T00:00:00Z') - r[2] * 864e5 + 6 * 36e5).toISOString()
  const day1 = new Date(Date.parse(today + 'T00:00:00Z') + (r[2] + 1) * 864e5 + 6 * 36e5).toISOString()
  const { data } = await sb.from('shifts').select('id,starts_at,ends_at,staff(full_name),clients(full_name)').gte('starts_at', day0).lt('starts_at', day1).order('starts_at', { ascending: false }).limit(300)
  const ent = await entriesFor(sb, (data ?? []).map((x: any) => x.id))
  const all = (data ?? []).map((x: any) => ({ x, st: visitState(x, ent.get(x.id)) })).filter(({ x }) => !q || `${(x.clients as any)?.full_name} ${(x.staff as any)?.full_name}`.toLowerCase().includes(q))
  const count = (s: VState) => all.filter((v) => v.st === s).length
  const rows = all.filter((v) => !sp.s || v.st === sp.s)
  const href = (o: Record<string, string | undefined>) => { const p = new URLSearchParams(); const m = { r: sp.r, s: sp.s, q: sp.q, ...o }; Object.entries(m).forEach(([k, v]) => v && p.set(k, v)); return `/visits?${p}` }
  return (
    <div className="stack">
      <header className="page-head"><div><h1>Visits</h1><p>Every scheduled visit, with whether someone clocked in.</p></div>
        <div className="seg">{RANGES.map(([k, l]) => <Link key={k} href={href({ r: k })} aria-current={r[0] === k ? 'page' : undefined}>{l}</Link>)}</div></header>
      <div className="seg" style={{ alignSelf: 'flex-start' }}>
        <Link href={href({ s: undefined })} aria-current={!sp.s ? 'page' : undefined}>All {all.length}</Link>
        {STATES.map((s) => <Link key={s} href={href({ s })} aria-current={sp.s === s ? 'page' : undefined}>{VLABEL[s]} {count(s)}</Link>)}
      </div>
      <form className="toolbar" action="/visits"><input type="search" name="q" defaultValue={sp.q ?? ''} placeholder="Search client or caregiver" aria-label="Search visits" />{sp.r && <input type="hidden" name="r" value={sp.r} />}{sp.s && <input type="hidden" name="s" value={sp.s} />}<button className="ghost">Search</button><span className="muted num">{rows.length} rows</span></form>
      <div className="table-wrap"><table><thead><tr><th>When</th><th>Client</th><th>Caregiver</th><th>Status</th></tr></thead>
        <tbody>{rows.length ? rows.map(({ x, st }) => <tr key={x.id}><td>{dlabel(dkey(x.starts_at))}<br /><span className="muted num">{tm(x.starts_at)}–{tm(x.ends_at)}</span></td><td>{(x.clients as any)?.full_name}</td><td>{(x.staff as any)?.full_name}</td><td><span className={`pill ${VTONE[st]}`}>{VLABEL[st]}</span></td></tr>) : <tr><td colSpan={4} className="muted">No visits match.</td></tr>}</tbody></table></div>
    </div>
  )
}
