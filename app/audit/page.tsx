import { redirect } from 'next/navigation'
import { me } from '@/lib/db'
import { fmt } from '@/lib/readiness'

export const metadata = { title: 'Audit log' }

export default async function Audit({ searchParams }: { searchParams: Promise<{ table?: string; page?: string }> }) {
  const { sb, me: m } = await me()
  if (m.role !== 'owner') redirect('/')
  const { table, page } = await searchParams
  const index = Math.max(1, Math.min(100000, Number.parseInt(page || '1',10) || 1))
  const offset = (index-1)*50
  const href = (n:number) => '/audit?' + new URLSearchParams({ ...(table ? {table} : {}), page:String(n) })
  let q = sb.from('audit_log').select('id,at,actor,action,table_name,row_id,before,after').order('at', { ascending: false }).range(offset, offset+50)
  if (table) q = q.eq('table_name', table)
  const [{ data: rows, error }, { data: staff }] = await Promise.all([q, sb.from('staff').select('id,full_name')])
  const who = new Map((staff ?? []).map((s) => [s.id, s.full_name]))
  const changed = (b: any, a: any) => (b && a ? Object.keys(a).filter((k) => JSON.stringify(a[k]) !== JSON.stringify(b[k])).join(', ') : '')
  return (
    <div className="gr-workarea">
      <header className="work-head"><h1>Audit log</h1><p>Record changes and client-record views, newest first.</p></header>
      <form className="work-tools"><label>Record type<select name="table" defaultValue={table || ''}><option value="">All record types</option>{Array.from(new Set(['clients','time_entries','service_notes','requirements','shifts','staff',...(table?[table]:[])])).map(t=><option value={t} key={t}>{t.replaceAll('_',' ')}</option>)}</select></label><button>Apply</button><a href="/audit">Reset</a></form>
      <div className="table-wrap audit-list"><table>
        <thead><tr><th>When</th><th>Who</th><th>Action</th><th>Record</th><th>Fields changed</th></tr></thead>
        <tbody>
          {(rows ?? []).slice(0,50).map((r) => (
            <tr key={r.id}><td>{fmt(r.at)}</td><td>{r.actor ? who.get(r.actor) ?? r.actor : 'system'}</td><td><span className="event-label">{r.action}</span></td><td>{r.table_name} · {r.row_id?.slice(0, 8)}</td><td>{changed(r.before, r.after) || '—'}</td></tr>
          ))}
        </tbody>
      </table></div>
      {error ? <p role="alert">Audit entries could not be loaded.</p> : !rows?.length && <p className="empty">No entries on this page.</p>}
      <nav className="work-pager" aria-label="Audit pages">{index>1 && <a href={href(index-1)}>Previous</a>}<span>Page {index}</span>{(rows?.length ?? 0)>50 && <a href={href(index+1)}>Next</a>}</nav>
    </div>
  )
}
