import { redirect } from 'next/navigation'
import { revalidatePath } from 'next/cache'
import { me, mine, isManager } from '@/lib/db'
import { day } from '@/lib/readiness'
import { fl, unfl } from '@/lib/flash'

export const metadata = { title: 'Authorizations' }

const back = (msg: string) => redirect(`/authorizations?msg=${fl(msg)}`)
const ISO = /^\d{4}-\d{2}-\d{2}$/

// Record an authorization from the payer (a new one or a renewal). Managers enter them; the server writes for their own agency.
async function addAuth(fd: FormData) {
  'use server'
  const { me: m } = await me()
  if (!isManager(m)) back('Only the office can add authorizations.')
  const client = String(fd.get('client_id') ?? ''), num = String(fd.get('auth_number') ?? '').trim().slice(0, 60)
  const starts = String(fd.get('starts_on') ?? ''), ends = String(fd.get('ends_on') ?? ''), hours = Number(fd.get('hours'))
  if (!client || !num || !ISO.test(starts) || !ISO.test(ends)) back('Fill in the client, authorization number and both dates.')
  if (ends < starts) back('The end date cannot be before the start date.')
  if (!Number.isFinite(hours) || hours < 0 || hours > 10000) back('Enter the authorized hours (0 to 10,000).')
  const a = (await mine())
  const { data: c } = await a.from('clients').select('id').eq('id', client).maybeSingle() // this agency's client only
  if (!c) back('That client was not found.')
  const { error } = await a.from('authorizations').insert({ client_id: client, auth_number: num, starts_on: starts, ends_on: ends, hours_authorized: hours })
  if (error) back('The authorization was not saved. Check the details and try again.')
  revalidatePath('/authorizations')
  back(`Authorization ${num} saved.`)
}

// For an entry made by mistake. Kept in the audit log.
async function removeAuth(fd: FormData) {
  'use server'
  const { me: m } = await me()
  if (m.role !== 'owner' && m.role !== 'admin') back('Only the owner or an admin can remove an authorization.')
  const { data, error } = await (await mine()).from('authorizations').delete().eq('id', String(fd.get('id'))).select('id')
  back(error || !data?.length ? 'Nothing was removed.' : 'Authorization removed. The change is in the audit log.')
}

const days = (a: string, b: string) => Math.round((Date.parse(b) - Date.parse(a)) / 864e5)

export default async function Authorizations({ searchParams }: { searchParams: Promise<{ q?: string; msg?: string }> }) {
  const sp = await searchParams, q = (sp.q ?? '').trim().toLowerCase().slice(0, 60), msg = unfl(sp.msg)
  const { sb, me: m } = await me()
  if (!isManager(m)) redirect('/')
  const canRemove = m.role === 'owner' || m.role === 'admin'
  const [{ data: auths }, { data: shifts }, { data: clients }] = await Promise.all([
    sb.from('authorizations').select('id,client_id,auth_number,starts_on,ends_on,hours_authorized,clients(full_name)').order('ends_on'),
    sb.from('shifts').select('client_id,starts_at,ends_at').gte('starts_at', new Date(Date.now() - 400 * 864e5).toISOString()),
    sb.from('clients').select('id,full_name').order('full_name'),
  ])
  const now = Date.now(), today = day(new Date())
  const rows = (auths ?? []).map((a: any) => {
    const mine = (shifts ?? []).filter((s: any) => s.client_id === a.client_id)
    const hrs = (s: any) => (Date.parse(s.ends_at) - Date.parse(s.starts_at)) / 36e5
    const used = mine.filter((s: any) => day(new Date(s.starts_at)) >= a.starts_on && day(new Date(s.starts_at)) <= a.ends_on && Date.parse(s.starts_at) <= now).reduce((t: number, s: any) => t + hrs(s), 0)
    const after = mine.filter((s: any) => Date.parse(s.starts_at) > now && day(new Date(s.starts_at)) > a.ends_on).length
    const recent = mine.filter((s: any) => Date.parse(s.starts_at) <= now && Date.parse(s.starts_at) > now - 30 * 864e5).length
    const left = days(today, a.ends_on), pct = a.hours_authorized ? used / a.hours_authorized : 0
    const st = left < 0 ? { t: 'Ended', tone: 'bad' } : pct >= 1 ? { t: 'Hours used up', tone: 'bad' } : pct >= .9 ? { t: 'Hours nearly used', tone: 'warn' } : left <= 30 ? { t: `Ends in ${left} day${left === 1 ? '' : 's'}`, tone: 'warn' } : { t: 'Active', tone: 'ok' }
    return { a, used, after, recent, st, pct }
  }).filter(({ a }) => !q || `${a.clients?.full_name} ${a.auth_number}`.toLowerCase().includes(q))
  const attention = rows.filter((r) => r.st.tone !== 'ok' || r.after > 0).length
  return (
    <div className="stack">
      <header className="page-head"><div><h1>Authorizations</h1><p>Approved hours and dates for each client, and what has been used. Visits scheduled after an authorization ends need a decision before they happen. This page does not claim payer approval.</p></div></header>
      {msg && <p role="status" className="flash ok">{msg}</p>}
      <details className="panel fold"><summary><h2>Add an authorization</h2><span className="muted">A new one or a renewal from the payer</span></summary>
        <form action={addAuth} className="panel-body row">
          <label className="grow">Client<select name="client_id" required defaultValue=""><option value="" disabled>Choose a client</option>{(clients ?? []).map((c: any) => <option key={c.id} value={c.id}>{c.full_name}</option>)}</select></label>
          <label>Authorization number<input name="auth_number" required maxLength={60} autoComplete="off" /></label>
          <label>Starts<input type="date" name="starts_on" required /></label>
          <label>Ends<input type="date" name="ends_on" required /></label>
          <label>Hours authorized<input type="number" name="hours" required min={0} max={10000} step="0.25" inputMode="decimal" /></label>
          <button>Save authorization</button>
        </form></details>
      <div className="tiles">
        <div className="tile"><b>{rows.length}</b><span>authorizations</span></div>
        <div className={`tile${attention ? ' hot' : ''}`}><b>{attention}</b><span>need attention</span></div>
        <div className={`tile${rows.some((r) => r.after) ? ' hot' : ''}`}><b>{rows.reduce((t, r) => t + r.after, 0)}</b><span>visits after an end date</span></div>
      </div>
      <form className="toolbar" action="/authorizations"><input type="search" name="q" defaultValue={q} placeholder="Search client or authorization number" aria-label="Search authorizations" /><button className="ghost">Search</button><span className="muted num">{rows.length} rows</span></form>
      <div className="table-wrap"><table><thead><tr><th>Client</th><th>Authorization</th><th>Hours used</th><th>30-day visits</th><th>Visits after end</th>{canRemove && <th><span className="sr">Actions</span></th>}</tr></thead>
        <tbody>{rows.length ? rows.map(({ a, used, after, recent, st, pct }) => <tr key={a.id}>
          <td><b>{a.clients?.full_name}</b></td>
          <td><span className="num">{a.auth_number}</span><br /><span className="muted num">{a.starts_on} → {a.ends_on}</span><br /><span className={`pill ${st.tone}`}>{st.t}</span></td>
          <td className="num">{used.toFixed(1).replace(/\.0$/, '')} of {Number(a.hours_authorized)} h<span className="bar"><i style={{ width: `${Math.min(100, pct * 100)}%` }} /></span></td>
          <td className="num">{recent}</td>
          <td className="num">{after ? <span className="pill bad">{after}</span> : 0}</td>
          {canRemove && <td><details><summary className="muted">Remove</summary><form action={removeAuth}><input type="hidden" name="id" value={a.id} /><p className="muted">Only for an entry made by mistake.</p><button className="ghost sm danger" aria-label={`Yes, remove authorization ${a.auth_number}`}>Yes, remove</button></form></details></td>}</tr>) : <tr><td colSpan={canRemove ? 6 : 5} className="muted">No authorizations match. Add one above.</td></tr>}</tbody></table></div>
    </div>
  )
}
