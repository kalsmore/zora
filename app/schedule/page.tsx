import { revalidatePath } from 'next/cache'
import { redirect } from 'next/navigation'
import { fl, unfl } from '@/lib/flash'
import { me, isManager, mine } from '@/lib/db'
import { cancelVisit } from '@/lib/visits'
import Link from 'next/link'
import { chicagoToISO, fmt } from '@/lib/readiness'
import { weekDays, dayStartISO, shiftDay, dkey, dlabel, tm, initials, entriesFor, visitState, VLABEL, VTONE } from '@/lib/ops'

export const metadata = { title: 'Schedule' }

async function add(fd: FormData) {
  'use server'
  const { sb, me: m } = await me()
  if (!isManager(m)) return
  const v = (k: string) => String(fd.get(k))
  if (!v('client_id') || !v('staff_id') || !v('starts') || !v('ends') || v('ends') <= v('starts')) redirect(`/schedule?err=${fl('Choose a client and a person, and make sure the end is after the start.')}`)
  const weeks = Math.min(Math.max(Number(v('weeks') || 1), 1), 26)
  // Each week is its own Chicago clock time, so a daylight-saving change never moves the visit by an hour.
  const plus = (local: string, d: number) => { const t = new Date(`${local.slice(0, 10)}T12:00:00Z`); t.setUTCDate(t.getUTCDate() + d); return `${t.toISOString().slice(0, 10)}${local.slice(10)}` }
  const rows = Array.from({ length: weeks }, (_, i) => ({ client_id: v('client_id'), staff_id: v('staff_id'), starts_at: chicagoToISO(plus(v('starts'), i * 7)), ends_at: chicagoToISO(plus(v('ends'), i * 7)) }))
  for (const r of rows) { // every repeat is checked, not just the first
    const { data: clash } = await sb.from('shifts').select('id').eq('staff_id', r.staff_id).lt('starts_at', r.ends_at).gt('ends_at', r.starts_at).limit(1)
    if (clash?.length) redirect(`/schedule?err=${fl(`That person already has a visit at ${fmt(r.starts_at)}. Nothing was added. Pick another time or another person.`)}`)
  }
  const { error } = await sb.from('shifts').insert(rows)
  if (error) redirect(`/schedule?err=${fl('The visit could not be saved. Check the client, person and times, then try again.')}`)
  revalidatePath('/schedule')
  redirect('/schedule?ok=1')
}

async function remove(fd: FormData) {
  'use server'
  const { me: m } = await me()
  if (!isManager(m)) return
  const out: { told?: boolean } = {}
  const why = await cancelVisit(await mine(), String(fd.get('id')), out)
  revalidatePath('/schedule')
  redirect(why ? `/schedule?err=${fl(why)}` : `/schedule?done=${fl(`Visit cancelled. ${out.told ? 'The caregiver was told.' : 'No caregiver was told: message them from Office messages if someone was assigned.'} You can undo this on the Coverage page.`)}`)
}

export default async function Schedule({ searchParams }: { searchParams: Promise<{ w?: string; err?: string; done?: string; ok?: string; v?: string; q?: string; s?: string; o?: string }> }) {
  const sp = await searchParams, err = unfl(sp.err), done = unfl(sp.done)
  const off = Math.max(-26, Math.min(26, Number(sp.w) || 0)), view = sp.v === 'day' || sp.v === 'list' ? sp.v : 'week', qq = (sp.q ?? '').trim().toLowerCase().slice(0, 60), st = ['scheduled', 'done', 'missed'].includes(sp.s ?? '') ? sp.s! : '', dayOff = Math.max(-60, Math.min(60, Number(sp.o) || 0))
  const { sb, me: m } = await me()
  const mgr = isManager(m)
  const [{ data: shifts }, { data: clients }, { data: staff }] = await Promise.all([
    sb.from('shifts').select('id,starts_at,ends_at,staff(full_name),clients(full_name)').gte('ends_at', new Date().toISOString()).lte('starts_at', new Date(Date.now() + 14 * 864e5).toISOString()).order('starts_at'),
    mgr ? sb.from('clients').select('id,full_name').eq('active', true).order('full_name') : Promise.resolve({ data: [] }),
    mgr ? sb.from('staff').select('id,full_name').eq('active', true).order('full_name') : Promise.resolve({ data: [] }),
  ])
  const days = weekDays(off), todayKey = dkey(new Date().toISOString())
  const { data: wk } = await sb.from('shifts').select('id,starts_at,ends_at,staff(full_name),clients(full_name)').gte('starts_at', dayStartISO(days[0])).lt('starts_at', dayStartISO(shiftDay(days[6], 1))).order('starts_at')
  const ent = await entriesFor(sb, (wk ?? []).map((x: any) => x.id))
  const dk0 = dkey(new Date(Date.now() + dayOff * 864e5).toISOString())
  const { data: dayRows } = view === 'day' ? await sb.from('shifts').select('id,starts_at,ends_at,staff(full_name),clients(full_name)').gte('starts_at', dayStartISO(dk0)).lt('starts_at', dayStartISO(shiftDay(dk0, 1))).order('starts_at') : { data: [] as any[] }
  const ent2 = view === 'day' ? await entriesFor(sb, (dayRows ?? []).map((x: any) => x.id)) : ent
  const hit = (x: any) => (!qq || `${(x.staff as any)?.full_name ?? 'unassigned'} ${(x.clients as any)?.full_name ?? ''}`.toLowerCase().includes(qq)) && (!st || (st === 'done' ? ['done', 'active'] : st === 'missed' ? ['missed'] : ['upcoming']).includes(visitState(x, ent.get(x.id))))
  const lanes = new Map<string, any[]>()
  ;(wk ?? []).filter(hit).forEach((x: any) => { const n = (x.staff as any)?.full_name ?? 'Unassigned'; lanes.set(n, [...(lanes.get(n) ?? []), x]) })
  const hrs = (l: any[]) => l.reduce((a, x) => a + (Date.parse(x.ends_at) - Date.parse(x.starts_at)) / 36e5, 0)
  return (
    <>
      <header className="page-head"><div><h1>Scheduling calendar</h1><p>{view === 'day' ? dlabel(dkey(new Date(Date.now() + dayOff * 864e5).toISOString())) : `${dlabel(days[0])} – ${dlabel(days[6])}`}</p></div>
        <div className="seg" role="group" aria-label="View">{([['week', 'Week'], ['day', 'Day'], ['list', 'List']] as const).map(([k, l]) => <Link key={k} href={`/schedule?v=${k}${qq ? `&q=${encodeURIComponent(qq)}` : ''}${st ? `&s=${st}` : ''}`} aria-current={view === k ? 'page' : undefined}>{l}</Link>)}</div></header>
      <form className="row sched-filters" method="get" action="/schedule">
        <input type="hidden" name="v" value={view} />
        <label className="grow">Search<input type="search" name="q" defaultValue={qq} placeholder="Caregiver or client name" /></label>
        <label>Status<select name="s" defaultValue={st}><option value="">All statuses</option><option value="scheduled">Scheduled</option><option value="done">Completed or in progress</option><option value="missed">No clock-in</option></select></label>
        <button>Filter</button>
        {view !== 'list' && <span className="seg" role="group" aria-label="Move">{view === 'week'
          ? <><Link href={`/schedule?w=${off - 1}`}>← Previous</Link><Link href="/schedule" aria-current={off === 0 ? 'page' : undefined}>Today</Link><Link href={`/schedule?w=${off + 1}`}>Next →</Link></>
          : <><Link href={`/schedule?v=day&o=${dayOff - 1}`}>← Previous</Link><Link href="/schedule?v=day" aria-current={dayOff === 0 ? 'page' : undefined}>Today</Link><Link href={`/schedule?v=day&o=${dayOff + 1}`}>Next →</Link></>}</span>}
      </form>
      {view !== 'list' && <div className="legend" style={{ marginBottom: 10 }}><span>● Completed or in progress</span><span>● Scheduled</span><span>● No clock-in</span></div>}
      {view === 'day' && (() => {
        const dk = dkey(new Date(Date.now() + dayOff * 864e5).toISOString())
        const list = (dayRows ?? []).filter(hit)
        return <section className="panel" style={{ marginBottom: '1rem' }}><div className="panel-head"><h2>{dlabel(dk)}</h2><span className="meta num">{list.length} visit{list.length === 1 ? '' : 's'}</span></div><div className="panel-body">
          <ul className="rows">{list.map((x: any) => { const sv = visitState(x, ent2.get(x.id)); return <li key={x.id}><div className="row"><span className="when">{tm(x.starts_at)} – {tm(x.ends_at)}</span><span className="grow">{(x.clients as any)?.full_name}<span className="sub">{(x.staff as any)?.full_name ?? 'Unassigned'}</span></span><span className={`chipv ${VTONE[sv]}`}>{VLABEL[sv]}</span></div></li> })}</ul>
          {!list.length && <p className="empty">No visits {qq || st ? 'match this filter' : 'on this day'}.</p>}</div></section>
      })()}
      {view === 'week' && <section className="panel week" style={{ marginBottom: '1rem' }}>
        {lanes.size ? (
          <table><thead><tr><th>Caregiver lane</th>{days.map((d) => <th key={d} className={d === todayKey ? 'today' : ''}>{dlabel(d)}</th>)}</tr></thead>
            <tbody>{[...lanes].map(([name, list]) => (
              <tr key={name}>
                <td className="lane"><div className="who"><span className="avatar">{initials(name)}</span><span>{name}<small>{list.length} visit{list.length > 1 ? 's' : ''} · {hrs(list).toFixed(1).replace(/\.0$/, '')} h</small></span></div></td>
                {days.map((d) => <td key={d}>{list.filter((x) => dkey(x.starts_at) === d).map((x) => { const st = visitState(x, ent.get(x.id)); return <span key={x.id} className={`chipv ${VTONE[st]}`} title={VLABEL[st]}><b>{tm(x.starts_at)}</b>{(x.clients as any)?.full_name}</span> })}</td>)}
              </tr>
            ))}</tbody></table>
        ) : <p className="empty" style={{ margin: 16 }}>{qq || st ? 'No visits match this filter.' : 'Nothing scheduled this week.'}</p>}
      </section>}
      {err && <p role="alert" className="err">{err}</p>}
      {done && <p role="status" className="status green lg">{done}</p>}
      {sp.ok && <p role="status" className="status green lg">Visit added.</p>}
      {mgr && (
        <section className="card" style={{ marginBottom: '1rem' }}>
          <h2>Add shift</h2>
          <form action={add} className="row">
            <label>Client<select name="client_id" required>{clients!.map((c) => <option key={c.id} value={c.id}>{c.full_name}</option>)}</select></label>
            <label>Contractor<select name="staff_id" required>{staff!.map((s) => <option key={s.id} value={s.id}>{s.full_name}</option>)}</select></label>
            <label>Start<input type="datetime-local" name="starts" required /></label>
            <label>End<input type="datetime-local" name="ends" required /></label>
            <label>Repeat weekly for (weeks)<input type="number" name="weeks" min="1" max="26" defaultValue="1" /></label>
            <button>Add</button>
          </form>
        </section>
      )}
      <details open={view === 'list'}><summary className="muted" style={{ cursor: 'pointer', marginBottom: 12 }}>Day-by-day list (next 14 days) and cancel</summary>
      {(() => {
        const byDay = new Map<string, NonNullable<typeof shifts>>()
        ;(shifts ?? []).filter(hit).forEach((x) => { const d = new Date(x.starts_at).toLocaleDateString('en-US', { timeZone: 'America/Chicago', weekday: 'long', month: 'short', day: 'numeric' }); byDay.set(d, [...(byDay.get(d) ?? []), x]) })
        const t = (iso: string) => new Date(iso).toLocaleTimeString('en-US', { timeZone: 'America/Chicago', hour: 'numeric', minute: '2-digit' })
        return byDay.size ? [...byDay].map(([d, list]) => (
          <section key={d} className="panel">
            <div className="panel-head"><h2>{d}</h2><span className="meta num">{list.length} visit{list.length > 1 ? 's' : ''}</span></div>
            <div className="panel-body"><ul className="rows">
              {list.map((x) => (
                <li key={x.id}><div className="row">
                  <span className="when">{t(x.starts_at)} – {t(x.ends_at)}</span>
                  <span className="grow">{(x.clients as any)?.full_name}<span className="sub">{(x.staff as any)?.full_name}</span></span>
                  {mgr && <form action={remove}><input type="hidden" name="id" value={x.id} /><button className="ghost sm">Cancel</button></form>}
                </div></li>
              ))}
            </ul></div>
          </section>
        )) : <p className="empty">Nothing scheduled in the next 14 days. Add a visit and it shows up here for the person assigned.</p>
      })()}
      </details>
    </>
  )
}
