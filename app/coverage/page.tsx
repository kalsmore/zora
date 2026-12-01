import { redirect } from 'next/navigation'
import { revalidatePath } from 'next/cache'
import { LifeBuoy, Plus } from 'lucide-react'
import { me, isManager, mine } from '@/lib/db'
import { fl, unfl } from '@/lib/flash'
import { must, wrote, CLASH } from '@/lib/act'
import { chicagoToISO } from '@/lib/readiness'
import { notifyAssigned } from '@/lib/agent'
import { dkey, dlabel, tm, entriesFor, visitState } from '@/lib/ops'

export const metadata = { title: 'Coverage' }

async function mgr() { const x = await me(); if (!isManager(x.me)) redirect('/'); return x }
const back = (e?: string, ok?: string) => redirect(e ? `/coverage?err=${fl(e)}` : ok ? `/coverage?ok=${fl(ok)}` : '/coverage')

// A caregiver is never double-booked and must be active.
async function ok(sb: any, staff: string, starts: string, ends: string, except = '') {
  const { data: who } = await sb.from('staff').select('active').eq('id', staff).maybeSingle()
  if (!who?.active) return 'That caregiver is not active.'
  let q = sb.from('shifts').select('id').eq('staff_id', staff).lt('starts_at', ends).gt('ends_at', starts).limit(1)
  if (except) q = q.neq('id', except)
  return (await q).data?.length ? 'That caregiver already has a visit at that time.' : ''
}

async function add(fd: FormData) {
  'use server'
  const { sb } = await mgr()
  const v = (k: string) => String(fd.get(k) ?? ''), staff = v('staff_id') || null
  if (!v('client_id') || !v('starts') || !v('ends')) back('Pick a client, start and end.')
  const starts = chicagoToISO(v('starts')), ends = chicagoToISO(v('ends'))
  if (Date.parse(ends) <= Date.parse(starts)) back('The end must be after the start.')
  if (staff) { const e = await ok(sb, staff, starts, ends); if (e) back(e) }
  const { data, error } = await sb.from('shifts').insert({ client_id: v('client_id'), staff_id: staff, starts_at: starts, ends_at: ends }).select('id').single()
  if (error || !data) back(error?.code === '23P01' ? CLASH['23P01'] : 'The visit could not be added.')
  if (staff) await notifyAssigned((await mine()), data!.id, staff)
  revalidatePath('/coverage'); back(undefined, staff ? 'Visit added and the caregiver was told. It is listed under Upcoming visits.' : 'Open shift added. It is listed under Needs a caregiver, and the AI will offer a free caregiver on its next check.')
}

async function assign(fd: FormData) {
  'use server'
  const { sb } = await mgr()
  const id = String(fd.get('id')), staff = String(fd.get('staff_id'))
  const { data: s } = await sb.from('shifts').select('starts_at,ends_at,staff_id').eq('id', id).single()
  if (!s) back('That visit no longer exists.')
  const e = await ok(sb, staff, s!.starts_at, s!.ends_at, id); if (e) back(e)
  must(await sb.from('shifts').update({ staff_id: staff }).eq('id', id).select('id'), '/coverage', 'The caregiver was not assigned. Nothing was changed.', { rows: true, codes: CLASH })
  const undoable = wrote(await (await mine()).from('undo_log').insert({ kind: 'shift_reassigned', shift_id: id, data: { from: s!.staff_id, to: staff } }))
  await notifyAssigned((await mine()), id, staff)
  revalidatePath('/coverage'); back(undefined, `Caregiver assigned and told. The visit moved to Upcoming visits.${undoable ? '' : ' (This change could not be added to Recently changed, so it cannot be undone there.)'}`)
}

async function edit(fd: FormData) {
  'use server'
  const { sb } = await mgr()
  const id = String(fd.get('id')), starts = chicagoToISO(String(fd.get('starts'))), ends = chicagoToISO(String(fd.get('ends')))
  if (Date.parse(ends) <= Date.parse(starts)) back('The end must be after the start.')
  const { data: s } = await sb.from('shifts').select('staff_id').eq('id', id).single()
  if (s?.staff_id) { const e = await ok(sb, s.staff_id, starts, ends, id); if (e) back(e) }
  must(await sb.from('shifts').update({ starts_at: starts, ends_at: ends }).eq('id', id).select('id'), '/coverage', 'The visit times were not changed.', { rows: true, codes: CLASH })
  revalidatePath('/coverage'); back(undefined, 'Visit times updated.')
}

async function remove(fd: FormData) {
  'use server'
  const { sb } = await mgr()
  const id = String(fd.get('id'))
  const { data: used } = await sb.from('time_entries').select('id').eq('shift_id', id).limit(1)
  if (used?.length) back('Someone already clocked in for this visit, so it cannot be deleted.')
  const { data: row } = await sb.from('shifts').select('id,client_id,staff_id,starts_at,ends_at').eq('id', id).maybeSingle()
  if (!row) back('That visit no longer exists.')
  // The undo copy is saved first: a visit is never deleted without a way to bring it back.
  must(await (await mine()).from('undo_log').insert({ kind: 'shift_deleted', shift_id: id, data: row }), '/coverage', 'The visit was not deleted. Try again.')
  must(await sb.from('shifts').delete().eq('id', id).select('id'), '/coverage', 'The visit was not deleted. Someone may have clocked in for it.', { rows: true })
  revalidatePath('/coverage'); back(undefined, 'Visit deleted. You can undo this under Recently changed.')
}

// Puts a deleted or reassigned visit back the way it was (within 7 days). Never double-books: if the old caregiver is no longer free, the visit comes back open.
async function undo(fd: FormData) {
  'use server'
  const { sb } = await mgr(), a = (await mine())
  const { data: u } = await a.from('undo_log').select('*').eq('id', String(fd.get('id'))).is('done_at', null).gte('at', new Date(Date.now() - 7 * 864e5).toISOString()).maybeSingle()
  if (!u) back('That change can no longer be undone.')
  const d = u!.data as any
  if (u!.kind === 'shift_deleted') {
    const { data: exists } = await a.from('shifts').select('id').eq('id', u!.shift_id).maybeSingle()
    if (exists) back('That visit is already back.')
    const free = d.staff_id && !(await ok(sb, d.staff_id, d.starts_at, d.ends_at))
    const { error } = await a.from('shifts').insert({ ...d, staff_id: free ? d.staff_id : null })
    if (error) back('The visit could not be restored (is the client still active?).')
  } else {
    const { data: s } = await a.from('shifts').select('starts_at,ends_at,staff_id').eq('id', u!.shift_id).maybeSingle()
    if (!s) back('That visit no longer exists.')
    if (s!.staff_id !== d.to) back('The visit has changed again since, so this cannot be undone.')
    const free = d.from && !(await ok(sb, d.from, s!.starts_at, s!.ends_at, u!.shift_id))
    // Only if it still belongs to the person it was given to (another manager may have moved it meanwhile).
    must(await a.from('shifts').update({ staff_id: free ? d.from : null }).eq('id', u!.shift_id).eq('staff_id', d.to).select('id'), '/coverage', 'The visit has changed again since, so this cannot be undone.', { rows: true })
    if (free) await notifyAssigned(a, u!.shift_id, d.from)
  }
  // Marked done only once; a second click (or a second manager) cannot apply the same undo twice.
  must(await a.from('undo_log').update({ done_at: new Date().toISOString() }).eq('id', u!.id).is('done_at', null).select('id'), '/coverage', 'Undone, but it may still be listed under Recently changed.', { rows: true })
  revalidatePath('/coverage'); back(undefined, 'Undone.')
}

// Chicago wall-clock value for a datetime-local box.
const local = (iso: string) => new Date(iso).toLocaleString('sv-SE', { timeZone: 'America/Chicago' }).slice(0, 16).replace(' ', 'T')

export default async function Coverage({ searchParams }: { searchParams: Promise<{ err?: string; ok?: string }> }) {
  const q = await searchParams, err = unfl(q.err), okMsg = unfl(q.ok)
  const { sb } = await mgr()
  const now = Date.now()
  const [{ data: shifts }, { data: staff }, { data: clients }] = await Promise.all([
    sb.from('shifts').select('id,starts_at,ends_at,staff_id,staff(full_name,active),clients(full_name)').gte('starts_at', new Date(now - 4 * 36e5).toISOString()).lte('starts_at', new Date(now + 14 * 864e5).toISOString()).order('starts_at'),
    sb.from('staff').select('id,full_name').eq('active', true).eq('role', 'contractor').order('full_name'),
    sb.from('clients').select('id,full_name').eq('active', true).order('full_name'),
  ])
  const ent = await entriesFor(sb, (shifts ?? []).map((x: any) => x.id))
  const { data: recent } = await (await mine()).from('undo_log').select('id,at,kind,shift_id,data').is('done_at', null).gte('at', new Date(now - 7 * 864e5).toISOString()).order('at', { ascending: false }).limit(8)
  const ids = [...new Set((recent ?? []).flatMap((r: any) => [r.data?.client_id, r.data?.from, r.data?.to].filter(Boolean)))]
  const { data: names } = ids.length ? await (await mine()).from('staff').select('id,full_name').in('id', ids) : { data: [] }
  const { data: cnames } = ids.length ? await (await mine()).from('clients').select('id,full_name').in('id', ids) : { data: [] }
  const nm = (id?: string) => [...(names ?? []), ...(cnames ?? [])].find((n: any) => n.id === id)?.full_name ?? 'nobody'
  const who = (x: any) => (Array.isArray(x.staff) ? x.staff[0] : x.staff)
  // Open = nobody (or an inactive person) is on it. Waiting = a caregiver is on it but has not clocked in; that is not open, so it leaves this list the moment it is assigned.
  const open = (shifts ?? []).filter((x: any) => !x.staff_id || who(x)?.active === false)
  const waiting = (shifts ?? []).filter((x: any) => x.staff_id && who(x)?.active !== false && visitState(x, ent.get(x.id), now) === 'missed')
  const shown = new Set([...open, ...waiting].map((x: any) => x.id))
  const upcoming = (shifts ?? []).filter((x: any) => !shown.has(x.id) && Date.parse(x.ends_at) > now) // everything else coming in the next 14 days, so an added visit never vanishes
  const row = (x: any, why: string) => (
    <li key={x.id}><div className="row">
      <span className="when">{dlabel(dkey(x.starts_at))}<br />{tm(x.starts_at)}–{tm(x.ends_at)}</span>
      <span className="grow">{(x.clients as any)?.full_name ?? (Array.isArray(x.clients) ? x.clients[0]?.full_name : '')}<span className="sub">{who(x)?.full_name ? <><b>Caregiver: {who(x)?.full_name}</b> · {why}</> : <>Nobody assigned · {why}</>}</span></span>
      <form action={assign} className="row"><input type="hidden" name="id" value={x.id} />
        <select name="staff_id" aria-label="Assign to" required defaultValue=""><option value="" disabled>{x.staff_id ? 'Change caregiver…' : 'Choose caregiver'}</option>{(staff ?? []).filter((s: any) => s.id !== x.staff_id).map((s: any) => <option key={s.id} value={s.id}>{s.full_name}</option>)}</select>
        <button className="sm">Assign</button></form>
      <details><summary className="ghost sm" style={{ cursor: 'pointer' }}>Edit</summary>
        <form action={edit} className="row" style={{ marginTop: 8 }}><input type="hidden" name="id" value={x.id} />
          <label>Start<input type="datetime-local" name="starts" required defaultValue={local(x.starts_at)} /></label>
          <label>End<input type="datetime-local" name="ends" required defaultValue={local(x.ends_at)} /></label><button className="sm">Save</button></form></details>
      <form action={remove}><input type="hidden" name="id" value={x.id} /><button className="ghost sm danger" title="Delete this visit">Delete</button></form>
    </div></li>
  )
  return (
    <div className="stack">
      <header className="page-head"><div><h1>Open shifts &amp; coverage</h1><p>Visits in the next 14 days with no one working them. Assigning a caregiver moves the visit off this list and sends them a message.</p></div></header>
      {err && <p role="alert" className="flash bad">{err}</p>}
      {okMsg && <p role="status" className="flash ok">{okMsg}</p>}
      <section className="panel"><div className="panel-head"><h2>Add an open shift</h2></div><div className="panel-body">
        <form action={add} className="row">
          <label>Client<select name="client_id" required defaultValue=""><option value="" disabled>Choose client</option>{(clients ?? []).map((c: any) => <option key={c.id} value={c.id}>{c.full_name}</option>)}</select></label>
          <label>Caregiver (optional)<select name="staff_id" defaultValue=""><option value="">Leave open</option>{(staff ?? []).map((s: any) => <option key={s.id} value={s.id}>{s.full_name}</option>)}</select></label>
          <label>Start<input type="datetime-local" name="starts" required /></label>
          <label>End<input type="datetime-local" name="ends" required /></label>
          <button><Plus size={14} aria-hidden /> Add</button>
        </form></div></section>
      <section className="panel"><div className="panel-head"><h2>Needs a caregiver</h2><span className="meta num">{open.length}</span></div><div className="panel-body">
        {open.length ? <ul className="rows">{open.map((x: any) => row(x, !x.staff_id ? 'No caregiver yet' : 'Caregiver is inactive'))}</ul>
        : <p className="empty" style={{ textAlign: 'center', padding: 24 }}><LifeBuoy size={28} aria-hidden /><br />Every visit in the next 14 days has a caregiver</p>}
      </div></section>
      {waiting.length > 0 && <section className="panel"><div className="panel-head"><h2>Assigned, waiting for clock-in</h2><span className="meta num">{waiting.length}</span></div><div className="panel-body">
        <ul className="rows">{waiting.map((x: any) => row(x, 'has not clocked in yet'))}</ul></div></section>}
      <section className="panel"><div className="panel-head"><h2>Upcoming visits (next 14 days)</h2><span className="meta num">{upcoming.length}</span></div><div className="panel-body">
        {upcoming.length ? <ul className="rows">{upcoming.map((x: any) => row(x, !x.staff_id ? 'No caregiver yet' : who(x)?.active === false ? 'Caregiver is inactive' : 'Scheduled'))}</ul> : <p className="empty" style={{ textAlign: 'center', padding: 24 }}>No other visits in the next 14 days</p>}</div></section>
      {!!recent?.length && <section className="panel"><div className="panel-head"><h2>Recently changed (undo within 7 days)</h2><span className="meta num">{recent.length}</span></div><div className="panel-body"><ul className="rows">{recent.map((r: any) => (
        <li key={r.id}><div className="row"><span className="grow">{r.kind === 'shift_deleted' ? `Deleted: ${nm(r.data?.client_id)}'s visit${r.data?.starts_at ? ` ${dlabel(dkey(r.data.starts_at))} ${tm(r.data.starts_at)}` : ''}` : `Reassigned from ${nm(r.data?.from)} to ${nm(r.data?.to)}`}<span className="sub">{new Date(r.at).toLocaleString('en-US', { timeZone: 'America/Chicago', month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' })}</span></span>
          <form action={undo}><input type="hidden" name="id" value={r.id} /><button className="ghost sm">Undo</button></form></div></li>))}</ul></div></section>}
    </div>
  )
}
