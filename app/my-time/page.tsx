import { revalidatePath } from 'next/cache'
import { redirect } from 'next/navigation'
import { me, isManager, one } from '@/lib/db'
import { fl, unfl } from '@/lib/flash'
import { periodStart, periodEnd, splitHours, hm } from '@/lib/pay'
import { chicagoDays } from '@/lib/ops'
import { Status } from '@/components/ui'
import { must } from '@/lib/act'
import { Flash } from '@/components/Flash'

export const metadata = { title: 'My time' }

const TZ = 'America/Chicago'
const day = (iso: string) => new Date(iso).toLocaleDateString('en-US', { timeZone: TZ, month: 'short', day: 'numeric', year: 'numeric' })
const clk = (iso: string) => new Date(iso).toLocaleTimeString('en-US', { timeZone: TZ, hour: 'numeric', minute: '2-digit' })
const pretty = (d: string) => new Date(`${d}T12:00:00Z`).toLocaleDateString('en-US', { timeZone: 'UTC', month: 'short', day: 'numeric', year: 'numeric' })

async function submit() {
  'use server'
  const { sb, me: m } = await me()
  const start = periodStart()
  const { count } = await sb.from('time_entries').select('id', { count: 'exact', head: true }).eq('staff_id', m.id).is('clock_out', null)
  if (count) redirect(`/my-time?msg=${fl('Clock out of your current visit before you submit.')}`)
  const { error } = await sb.from('timesheets').insert({ staff_id: m.id, period_start: start })
  redirect(`/my-time?msg=${fl(error ? (error.code === '23505' ? 'You already submitted this pay period.' : 'Could not submit. Try again.') : 'Timesheet submitted. Your manager will review it.')}`)
}

async function approve(fd: FormData) {
  'use server'
  const { sb, me: m } = await me()
  if (!isManager(m)) return
  must(await sb.from('timesheets').update({ status: 'approved', approved_by: m.id, approved_at: new Date().toISOString() }).eq('id', String(fd.get('id'))).eq('status', 'submitted').select('id'), '/my-time', 'The timesheet was not approved. It may already have been handled.', { rows: true })
  revalidatePath('/my-time')
}

export default async function MyTime({ searchParams }: { searchParams: Promise<{ msg?: string; err?: string; ok?: string }> }) {
  const flashQ = await searchParams, flash = unfl(flashQ.msg)
  const { sb, me: m } = await me()
  const start = periodStart(), end = periodEnd(start)
  const [from, to] = chicagoDays(start, end)
  const [{ data: rows }, { data: sheet }, { data: pending }] = await Promise.all([
    sb.from('time_entries').select('id,clock_in,clock_out,unscheduled_reason,clients(full_name)').eq('staff_id', m.id).gte('clock_in', from).lt('clock_in', to).order('clock_in', { ascending: false }),
    sb.from('timesheets').select('status,submitted_at').eq('staff_id', m.id).eq('period_start', start).maybeSingle(),
    isManager(m) ? sb.from('timesheets').select('id,period_start,staff(full_name)').eq('status', 'submitted').order('submitted_at') : Promise.resolve({ data: [] as any[] }),
  ])
  const h = splitHours(rows ?? [])
  return (
    <div className="stack">
      <Flash q={flashQ} />
      <header className="page-head"><div><h1>My time</h1><p>Your time entries for the current pay period.</p></div>
        {sheet ? <Status color={sheet.status === 'approved' ? 'green' : 'yellow'} label={sheet.status === 'approved' ? 'Timesheet approved' : 'Timesheet submitted'} lg />
          : <form action={submit}><button className="big">Submit timesheet</button></form>}</header>
      {flash && <p role="status" className="status green lg">{flash}</p>}
      <div className="tiles">
        <div className="tile"><b className="num">{hm(h.regular)}</b><span>Regular hours</span></div>
        <div className="tile"><b className="num">{hm(h.overtime)}</b><span>Overtime (over 40 h in a week)</span></div>
        <div className="tile"><b className="num">{hm(h.total)}</b><span>Total · {(rows ?? []).length} entr{(rows ?? []).length === 1 ? 'y' : 'ies'}</span></div>
        <div className="tile"><b>{pretty(start)} – {pretty(end)}</b><span>Pay period</span></div>
      </div>
      <section className="panel"><div className="panel-body table-wrap">
        <table><thead><tr><th>Date</th><th>Client</th><th>Clock in</th><th>Clock out</th><th>Total</th><th>Status</th></tr></thead>
          <tbody>{(rows ?? []).map((r) => <tr key={r.id}><td>{day(r.clock_in)}</td><td>{(one(r.clients) as any)?.full_name}{r.unscheduled_reason && <> <Status color="yellow" label="Unscheduled" /></>}</td><td>{clk(r.clock_in)}</td><td>{r.clock_out ? clk(r.clock_out) : '—'}</td><td>{hm(splitHours([r]).total)}</td><td><Status color={r.clock_out ? 'green' : 'yellow'} label={r.clock_out ? 'Completed' : 'In progress'} /></td></tr>)}</tbody></table>
        {!rows?.length && <p className="empty">No time entries in this pay period yet. They appear here after you clock in.</p>}
      </div></section>
      {isManager(m) && <section className="panel"><div className="panel-head"><h2>Timesheets waiting for approval</h2><span className="meta num">{(pending ?? []).length}</span></div><div className="panel-body">
        <ul className="rows">{(pending ?? []).map((t: any) => <li key={t.id}><div className="row"><span className="grow">{(one(t.staff) as any)?.full_name}<span className="sub">Pay period starting {pretty(t.period_start)}</span></span><form action={approve}><input type="hidden" name="id" value={t.id} /><button className="sm">Approve</button></form></div></li>)}</ul>
        {!pending?.length && <p className="empty">No timesheets are waiting.</p>}
      </div></section>}
    </div>
  )
}
