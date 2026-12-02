import { fl, unfl } from '@/lib/flash'
import { Fragment } from 'react'
import Link from 'next/link'
import { revalidatePath } from 'next/cache'
import { redirect } from 'next/navigation'
import { me, isManager, one } from '@/lib/db'
import { chicagoToISO, fmtShort } from '@/lib/readiness'
import { GeoForm, Elapsed, LiveClock } from '@/components/GeoForm'
import { Status } from '@/components/ui'
import { saved } from '@/lib/saved'

export const metadata = { title: 'Clock in / out' }

const num = (v: FormDataEntryValue | null) => (v ? Number(v) : null)
const WINDOW_MS = 15 * 60 * 1000 // same rule as the te_own_in policy
const TZ = 'America/Chicago'
const dayOf = (iso: string) => new Date(iso).toLocaleDateString('en-US', { timeZone: TZ, weekday: 'short', month: 'short', day: 'numeric' })
const timeOf = (iso: string) => new Date(iso).toLocaleTimeString('en-US', { timeZone: TZ, hour: 'numeric', minute: '2-digit' })
const dur = (a: string, b: string) => { const m = Math.max(0, Math.round((Date.parse(b) - Date.parse(a)) / 6e4)); return m >= 60 ? `${Math.floor(m / 60)}h ${m % 60}m` : `${m}m` }

async function clockIn(fd: FormData) {
  'use server'
  const { sb, me: m } = await me()
  const shift = fd.get('shift_id') ? String(fd.get('shift_id')) : null
  const reason = String(fd.get('reason') ?? '').trim() || null
  const { error } = await sb.from('time_entries').insert({ staff_id: m.id, shift_id: shift, client_id: String(fd.get('client_id')), unscheduled_reason: shift ? null : reason, in_lat: num(fd.get('lat')), in_lng: num(fd.get('lng')) })
  if (error) redirect(`/clock?error=${error.code === '23505' ? 'open' : 'denied'}`)
  revalidatePath('/clock')
}

async function clockOut(fd: FormData) {
  'use server'
  const { sb } = await me()
  const id = String(fd.get('id'))
  const { error } = await sb.rpc('clock_out', { eid: id, lat: num(fd.get('lat')), lng: num(fd.get('lng')) })
  const { data: after } = await sb.from('time_entries').select('clock_out').eq('id', id).maybeSingle()
  if (error || !after?.clock_out) redirect(`/clock?err=${fl('Clock-out was not saved. Press Clock out again before you leave the visit.')}`) // never send staff to the note as if it worked
  redirect(`/tlogs/new?entry=${id}`) // next step after a visit: the Zova-Log
}

async function useShiftEnd(fd: FormData) {
  'use server'
  const { sb, me: m } = await me()
  if (!isManager(m)) return
  const id = String(fd.get('id'))
  const { data: e } = await sb.from('time_entries').select('shifts(ends_at)').eq('id', id).single()
  const end = (e as any)?.shifts?.ends_at
  if (end) await saved(sb.from('time_entries').update({ clock_out: end, edit_reason: 'Closed at the scheduled end time' }).eq('id', id).is('clock_out', null), 'time_entries update')
  revalidatePath('/clock')
}

async function fixOut(fd: FormData) {
  'use server'
  const { sb, me: m } = await me()
  if (!isManager(m)) return
  const { error } = await sb.from('time_entries').update({ clock_out: chicagoToISO(String(fd.get('at'))), edit_reason: String(fd.get('reason') ?? '').trim() }).eq('id', String(fd.get('id')))
  if (error) redirect(`/clock?err=${fl(/reason/.test(error.message) ? 'Add a reason (5+ characters) for the change.' : /future|after/.test(error.message) ? 'Clock-out must be after clock-in and not in the future.' : 'The time was not saved. Try again.')}`)
  revalidatePath('/clock')
}

const ERR: Record<string, string> = { open: 'You’re already clocked in somewhere. Clock out first.', denied: 'That clock-in isn’t allowed yet. Scheduled visits open 15 minutes before the start time; unscheduled visits need a reason.' }

export default async function Clock({ searchParams }: { searchParams: Promise<{ error?: string; err?: string }> }) {
  const q = await searchParams, flash = unfl(q.err)
  const { sb, me: m } = await me()
  const mgr = isManager(m)
  const now = Date.now()
  const [{ data: open }, { data: shifts }, { data: clients }, { data: recent }] = await Promise.all([
    sb.from('time_entries').select('id,clock_in,unscheduled_reason,clients(full_name)').eq('staff_id', m.id).is('clock_out', null).maybeSingle(),
    sb.from('shifts').select('id,client_id,starts_at,ends_at,clients(full_name)').eq('staff_id', m.id)
      .gte('ends_at', new Date(now).toISOString()).lte('starts_at', new Date(now + 16 * 36e5).toISOString()).order('starts_at'),
    sb.from('clients').select('id,full_name').eq('active', true).order('full_name'),
    // Managers see everyone's entries, a contractor sees their own (row-level security).
    sb.from('time_entries').select('id,staff_id,clock_in,clock_out,in_lat,unscheduled_reason,edit_reason,edited_at,staff(full_name),clients(full_name),service_notes(id),shifts(ends_at)').order('clock_in', { ascending: false }).limit(20),
  ])
  const pending = (recent ?? []).filter((t) => t.staff_id === m.id && t.clock_out && !one(t.service_notes))

  return (
    <>
      <header className="page-head"><div><h1>Clock in / out</h1></div></header>
      <section className={`clock-hero${open ? ' on' : ''}`} aria-label="Clock status">
        <span className="state"><i aria-hidden />{open ? 'Clocked in' : shifts?.length ? 'Next visit today' : 'No scheduled visit'}</span>
        {open ? <Elapsed since={open.clock_in} /> : <LiveClock />}
        <p>{open ? `With ${(open.clients as any)?.full_name} since ${fmtShort(open.clock_in)}. Breaks are included in the total.` : shifts?.[0] ? `${(shifts[0].clients as any)?.full_name} at ${timeOf(shifts[0].starts_at)}. You're not clocked in.` : "You're not clocked in."}</p>
        <div className="row"><a className="big" href={open ? '#clock-out' : shifts?.some((s) => now >= Date.parse(s.starts_at) - WINDOW_MS) ? '#your-visits' : '#clock-no-shift'}>{open ? 'Clock out' : shifts?.some((s) => now >= Date.parse(s.starts_at) - WINDOW_MS) ? 'Clock in to a visit' : 'Clock in without a shift'}</a><Link className="big ghost" href="/schedule">View schedule</Link></div>
      </section>
      {flash && <p role="alert" className="err">{flash}</p>}
      {q.error && <p role="alert" className="err">{ERR[q.error] ?? ERR.denied}</p>}
      {!open && pending.length > 0 && <div className="todo-note" role="status"><span>{pending.length === 1 ? '1 visit is waiting for its note' : `${pending.length} visits are waiting for their notes`}</span><Link href="/notes">Write note →</Link></div>}

      <div className="grid" style={{ gridTemplateColumns: 'repeat(auto-fit, minmax(320px, 1fr))' }}>
        {open ? (
          <section id="clock-out" className="panel clock-card on">
            <div className="panel-body" style={{ paddingTop: 20 }}>
              <Status color="green" label="Clocked in" lg />
              <Elapsed since={open.clock_in} />
              <p className="muted" style={{ marginBottom: 18 }}>With <strong style={{ color: 'var(--ink)' }}>{(open.clients as any)?.full_name}</strong> since {fmtShort(open.clock_in)}{open.unscheduled_reason ? ' · unscheduled' : ''}</p>
              <GeoForm action={clockOut} fields={{ id: open.id }} label="Clock out" confirm="Tap again to clock out" />
              <p className="muted" style={{ marginTop: 10 }}>Next you’ll write the Zova-Log.</p>
            </div>
          </section>
        ) : (
          <>
            <section id="your-visits" className="panel">
              <div className="panel-head"><h2>Your visits</h2><span className="meta">Opens 15 min before start</span></div>
              <div className="panel-body">
                <ul className="rows">
                  {(shifts ?? []).map((s) => {
                    const ready = now >= Date.parse(s.starts_at) - WINDOW_MS
                    return (
                      <li key={s.id}><div className="row" style={{ alignItems: 'center' }}>
                        <span className="when">{fmtShort(s.starts_at)}</span>
                        <span className="grow">{(s.clients as any)?.full_name}<span className="sub">until {new Date(s.ends_at).toLocaleTimeString('en-US', { timeZone: 'America/Chicago', hour: 'numeric', minute: '2-digit' })}</span></span>
                        {ready ? <GeoForm action={clockIn} fields={{ shift_id: s.id, client_id: s.client_id }} label="Clock in" className="sm" />
                          : <span className="muted">Opens {new Date(Date.parse(s.starts_at) - WINDOW_MS).toLocaleTimeString('en-US', { timeZone: 'America/Chicago', hour: 'numeric', minute: '2-digit' })}</span>}
                      </div></li>
                    )
                  })}
                </ul>
                {!shifts?.length && <p className="empty">No visits on your schedule for the rest of today. Use “Not on the schedule?” if you’re helping a client anyway.</p>}
              </div>
            </section>

            <section id="clock-no-shift" className="panel">
              <div className="panel-head"><h2>Not on the schedule?</h2></div>
              <div className="panel-body">
                {clients?.length ? (
                  <GeoForm action={clockIn} fields={{}} label="Clock in without a shift" className="ghost">
                    <label>Client<select name="client_id" required defaultValue="">{[<option key="" value="" disabled>Choose a client</option>, ...clients.map((c) => <option key={c.id} value={c.id}>{c.full_name}</option>)]}</select></label>
                    <label>Reason<input name="reason" list="why-list" required minLength={3} maxLength={500} placeholder="Pick one or type your own" /><datalist id="why-list"><option value="Covering for a co-worker" /><option value="Client asked for extra help" /><option value="Visit was not on my schedule yet" /><option value="Schedule changed, office told me by phone" /></datalist></label>
                  </GeoForm>
                ) : <p className="empty">You can clock in without a shift for clients you’re assigned to.</p>}
                <p className="muted" style={{ marginTop: 10 }}>Your manager sees the reason with the time entry.</p>
              </div>
            </section>
          </>
        )}
      </div>
      <p className="muted">Your location is recorded at clock-in and clock-out. State EVV is still recorded in the EVV app.</p>

      <section>
        <h2 style={{ margin: '12px 0' }}>Recent entries</h2>
        {recent?.length ? (
          <ul className="entries">
            {recent.map((t, i) => {
              const head = i === 0 || dayOf(t.clock_in) !== dayOf(recent[i - 1].clock_in)
              const done = !!t.clock_out, noted = !!one(t.service_notes), mine = t.staff_id === m.id
              const stale = !done && Date.now() - Date.parse(t.clock_in) > 12 * 36e5
              return (
                <Fragment key={t.id}>
                {head && <li className="day-head" aria-hidden>{dayOf(t.clock_in)}</li>}
                <li className="entry">
                  <div>
                    {mgr && <div className="day">{(t.staff as any)?.full_name}</div>}
                    <div className="time">{timeOf(t.clock_in)} – {done ? timeOf(t.clock_out!) : '—'} · {(t.clients as any)?.full_name}</div>
                    {t.unscheduled_reason && <div className="why">Reason: {t.unscheduled_reason}</div>}
                    {t.edited_at && <div className="why">Time edited by the office{mgr && t.edit_reason ? `: ${t.edit_reason}` : ''}</div>}
                    <div className="tags">
                      {t.unscheduled_reason && <Status color="yellow" label="Unscheduled" />}
                      {mgr && <span className="why">{t.in_lat ? 'Location recorded' : 'Location not shared'}</span>}
                    </div>
                  </div>
                  <div className="end">
                    <span className="dur">{done ? dur(t.clock_in, t.clock_out!) : 'In progress'}</span>
                    {!done ? (stale && mgr
                      ? <div className="row"><form action={fixOut} className="row"><Status color="red" label="Open" /><input type="hidden" name="id" value={t.id} /><input type="datetime-local" name="at" required aria-label="Clock-out time" /><input name="reason" required minLength={5} maxLength={500} placeholder="Reason, e.g. forgot to clock out" aria-label="Reason for the change" /><button className="sm">Set</button></form>
                        {(t.shifts as any)?.ends_at && <form action={useShiftEnd}><input type="hidden" name="id" value={t.id} /><button className="sm ghost" title="Closes the visit at the time it was scheduled to end">Use scheduled end · {timeOf((t.shifts as any).ends_at)}</button></form>}</div>
                      : <Status color="green" label="Clocked in" />)
                      : noted ? <Status color="green" label="Note signed" />
                      : mine ? <Link href="/notes"><Status color="yellow" label="Zova-Log needed" /></Link>
                      : <Status color="yellow" label="No Zova-Log yet" />}
                  </div>
                </li>
                </Fragment>
              )
            })}
          </ul>
        ) : <p className="empty">Nothing here yet. After you clock in and out, your visits show up here, grouped by day.</p>}
      </section>
    </>
  )
}
