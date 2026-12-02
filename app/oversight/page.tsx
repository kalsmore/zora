import Link from 'next/link'
import { Status } from '@/components/ui'
import { revalidatePath } from 'next/cache'
import { redirect } from 'next/navigation'
import { me, isManager, rnDue } from '@/lib/db'
import { fmt } from '@/lib/readiness'
import { must, back } from '@/lib/act'
import { Flash } from '@/components/Flash'

export const metadata = { title: 'RN oversight' }

const KINDS = ['Initial assessment', 'Supervisory visit', 'Reassessment', 'Change in condition', 'Other']
const canSign = (role: string) => role === 'rn' || role === 'owner'

async function approve(fd: FormData) {
  'use server'
  const { sb, me: m } = await me()
  if (!canSign(m.role)) back('/oversight', 'Only an RN or the owner can approve a care plan.')
  must(await sb.from('clients').update({ care_plan_approved_by: m.id, care_plan_approved_at: new Date().toISOString() }).eq('id', String(fd.get('id'))).select('id'), '/oversight', 'The care plan was not approved. Nothing was saved.', { rows: true })
  revalidatePath('/oversight'); back('/oversight', undefined, 'Care plan approved.')
}

const DATE = /^\d{4}-\d{2}-\d{2}$/
async function visit(fd: FormData) {
  'use server'
  const { sb, me: m } = await me()
  if (!canSign(m.role)) back('/oversight', 'Only an RN or the owner can record an RN visit.')
  const v = (k: string) => String(fd.get(k) ?? '').trim() || null
  const on = v('visit_on'), next = v('next_due_on'), kind = v('kind')
  // A supervision record is a regulatory record: it is checked here, and the RN is told plainly if it was not saved.
  if (!v('client_id') || !on || !DATE.test(on)) back('/oversight', 'Pick the client and the visit date. The visit was not recorded.')
  if (on! > new Date().toLocaleDateString('sv-SE', { timeZone: 'America/Chicago' })) back('/oversight', 'The visit date cannot be in the future. The visit was not recorded.')
  if (!kind || !KINDS.includes(kind)) back('/oversight', 'Pick the kind of visit. The visit was not recorded.')
  if (next && (!DATE.test(next) || next <= on!)) back('/oversight', 'The next due date must be after the visit date. The visit was not recorded.')
  must(await sb.from('rn_visits').insert({ client_id: v('client_id'), rn_id: m.id, visit_on: on, kind, supervised_staff_id: v('supervised_staff_id'), notes: v('notes')?.slice(0, 4000) ?? null, next_due_on: next }),
    '/oversight', 'The RN visit was NOT recorded. Check the details and try again.')
  revalidatePath('/oversight'); back('/oversight', undefined, 'RN visit recorded.')
}

export default async function Oversight({ searchParams }: { searchParams: Promise<{ err?: string; ok?: string }> }) {
  const sp = await searchParams
  const { sb, me: m } = await me()
  if (!isManager(m)) redirect('/')
  const [{ data: clients }, { data: visits }, { data: tlogs }, { data: notes }, { data: staff }] = await Promise.all([
    sb.from('clients').select('id,full_name,care_plan,care_plan_approved_at,approver:staff!care_plan_approved_by(full_name)').eq('active', true).order('full_name'),
    sb.from('rn_visits').select('id,client_id,visit_on,kind,next_due_on,notes,rn:staff!rn_id(full_name),supervised:staff!supervised_staff_id(full_name)').order('visit_on', { ascending: false }),
    sb.from('tlogs').select('id,entered_at,level,summary,clients(full_name)').is('reviewed_at', null).order('entered_at', { ascending: false }),
    sb.from('service_notes').select('id').is('rn_reviewed_at', null),
    sb.from('staff').select('id,full_name').eq('role', 'contractor').eq('active', true).order('full_name'),
  ])
  const cs = clients ?? []
  const name = new Map(cs.map((c) => [c.id, c.full_name]))
  const due = rnDue(cs.map((c) => c.id), visits ?? []).sort((a, b) => (a.color === b.color ? 0 : a.color === 'red' ? -1 : b.color === 'red' ? 1 : a.color === 'yellow' ? -1 : 1))
  const order = { High: 0, Medium: 1, Low: 2 } as Record<string, number>
  const tl = (tlogs ?? []).sort((a, b) => order[a.level] - order[b.level])
  const sign = canSign(m.role)

  return (
    <>
      <header className="page-head"><div><h1>RN &amp; management oversight</h1><p>Review Zova-Logs, approve care plans and keep RN supervision visits on schedule.</p></div></header>
      <Flash q={sp} />
      <div className="grid">
        <section className="card">
          <h2>Zova-Logs to review ({tl.length})</h2>
          <ul className="list">
            {tl.slice(0, 20).map((t) => <li key={t.id} className="rv">{t.level === 'High' ? <Status color="red" label="High" /> : t.level === 'Medium' ? <Status color="yellow" label="Medium" /> : <span className="muted">Low</span>}<span className="grow"><Link href={`/tlogs/${t.id}`}>{t.summary}</Link><span className="sub">{(t.clients as any)?.full_name}, {fmt(t.entered_at)}</span></span></li>)}
            {!tl.length && <li className="muted">All Zova-Logs reviewed.</li>}
          </ul>
        </section>
        <section className="card">
          <h2>Zova-Logs to sign off</h2>
          <p>{notes?.length ? <><Status color="yellow" label={`${notes.length} waiting`} /> <Link href="/tlogs?open=1">Open Zova-Logs</Link></> : <Status color="green" label="All signed off" />}</p>
          <h2>Care plans waiting for approval</h2>
          <ul className="list">
            {cs.filter((c) => !c.care_plan_approved_at).map((c) => (
              <li key={c.id} className="rv">
                <i className={`dotc ${c.care_plan ? 'yellow' : 'red'}`} /><span className="grow"><Link href={`/people/${c.id}`}>{c.full_name}</Link><span className="sub">{c.care_plan ? 'Plan written, not approved' : 'No care plan yet'}</span></span>
                {sign && c.care_plan && <form action={approve}><input type="hidden" name="id" value={c.id} /><button className="ghost sm">Approve plan</button></form>}
              </li>
            ))}
            {cs.every((c) => c.care_plan_approved_at) && <li className="muted">All care plans approved.</li>}
          </ul>
        </section>
      </div>

      <section className="card" style={{ marginTop: '1rem' }}>
        <h2>RN visits by client</h2>
        <div className="table-wrap"><table>
          <thead><tr><th>Status</th><th>Client</th><th>Last RN visit</th><th>Next due</th></tr></thead>
          <tbody>
            {due.map((d) => (
              <tr key={d.client_id}><td><Status color={d.color} label={d.label} /></td><td><Link href={`/people/${d.client_id}`}>{name.get(d.client_id)}</Link></td>
                <td>{d.last ? `${d.last.visit_on}` : 'None on file'}</td><td>{d.last?.next_due_on ?? '—'}</td></tr>
            ))}
          </tbody>
        </table></div>
        {sign && (
          <form action={visit} style={{ marginTop: '1rem' }}>
            <h2>Record an RN visit</h2>
            <div className="row">
              <label>Client<select name="client_id" required>{cs.map((c) => <option key={c.id} value={c.id}>{c.full_name}</option>)}</select></label>
              <label>Visit type<select name="kind">{KINDS.map((k) => <option key={k}>{k}</option>)}</select></label>
              <label>Date<input type="date" name="visit_on" required /></label>
              <label>Contractor supervised<select name="supervised_staff_id"><option value="">—</option>{(staff ?? []).map((s) => <option key={s.id} value={s.id}>{s.full_name}</option>)}</select></label>
              <label>Next visit due<input type="date" name="next_due_on" /></label>
            </div>
            <label style={{ marginTop: '.5rem' }}>Findings / notes<textarea name="notes" /></label>
            <button style={{ marginTop: '.5rem' }}>Save RN visit</button>
          </form>
        )}
      </section>

      <section style={{ marginTop: '1rem' }}>
        <h2>Recent RN visits</h2>
        <div className="table-wrap"><table>
          <thead><tr><th>Date</th><th>Client</th><th>Type</th><th>RN</th><th>Contractor supervised</th><th>Notes</th></tr></thead>
          <tbody>
            {(visits ?? []).slice(0, 30).map((v) => (
              <tr key={v.id}><td>{v.visit_on}</td><td>{name.get(v.client_id)}</td><td>{v.kind}</td><td>{(v.rn as any)?.full_name}</td><td>{(v.supervised as any)?.full_name ?? '—'}</td><td>{v.notes}</td></tr>
            ))}
          </tbody>
        </table></div>
      </section>
    </>
  )
}
