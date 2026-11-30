import Link from 'next/link'
import { Status } from '@/components/ui'
import { me, isManager } from '@/lib/db'
import { fmt } from '@/lib/readiness'

export const metadata = { title: 'Zova-Logs' }

const LV: Record<string, React.ReactNode> = { High: <Status color="red" label="High" />, Medium: <Status color="yellow" label="Medium" />, Low: <span className="muted">Low</span> }

export default async function Tlogs({ searchParams }: { searchParams: Promise<{ client?: string; level?: string; open?: string }> }) {
  const q = await searchParams
  const { sb, me: m } = await me()
  let query = sb.from('tlogs').select('id,entered_at,types,level,summary,reviewed_at,clients(full_name),author:staff!entered_by(full_name)').order('entered_at', { ascending: false }).limit(100)
  if (q.client) query = query.eq('client_id', q.client)
  if (q.level) query = query.eq('level', q.level)
  if (q.open) query = query.is('reviewed_at', null)
  const [{ data: rows }, { data: clients }] = await Promise.all([query, sb.from('clients').select('id,full_name').order('full_name')])
  return (
    <>
      <div style={{ display: 'flex', alignItems: 'center', gap: '1rem', flexWrap: 'wrap' }}>
        <h1 style={{ margin: 0 }}>Zova-Logs</h1>
        <Link className="work-action" href="/tlogs/new">New Zova-Log</Link>
      </div>
      <form className="row" style={{ margin: '1rem 0' }}>
        <label>Individual<select name="client" defaultValue={q.client ?? ''}><option value="">All</option>{(clients ?? []).map((c) => <option key={c.id} value={c.id}>{c.full_name}</option>)}</select></label>
        <label>Level<select name="level" defaultValue={q.level ?? ''}><option value="">All</option><option>High</option><option>Medium</option><option>Low</option></select></label>
        {isManager(m) && <label style={{ flexDirection: 'row', alignItems: 'center' }}><input type="checkbox" name="open" value="1" defaultChecked={!!q.open} /> Not reviewed</label>}
        <button className="ghost">Filter</button>
      </form>
      <div className="table-wrap"><table>
        <thead><tr><th>Date</th><th>Individual</th><th>Type</th><th>Level</th><th>Summary</th><th>Entered by</th><th>Review</th></tr></thead>
        <tbody>
          {(rows ?? []).map((t) => (
            <tr key={t.id}>
              <td>{fmt(t.entered_at)}</td><td>{(t.clients as any)?.full_name}</td><td>{t.types.join(', ')}</td><td>{LV[t.level]}</td>
              <td><Link href={`/tlogs/${t.id}`}>{t.summary}</Link></td><td>{(t.author as any)?.full_name ?? '—'}</td>
              <td>{t.reviewed_at ? <Status color="green" label="Reviewed" /> : <Status color="yellow" label="Waiting" />}</td>
            </tr>
          ))}
          {!rows?.length && <tr><td colSpan={7} className="muted">{q.client || q.level || q.open ? 'No Zova-Logs match these filters.' : 'No Zova-Logs yet.'}</td></tr>}
        </tbody>
      </table></div>
    </>
  )
}
