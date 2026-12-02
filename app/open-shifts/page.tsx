import { revalidatePath } from 'next/cache'
import { redirect } from 'next/navigation'
import Link from 'next/link'
import { me, mine, isManager, one } from '@/lib/db'
import { fl, unfl } from '@/lib/flash'
import { must, wrote, CLASH } from '@/lib/act'
import { Flash } from '@/components/Flash'
import { Status } from '@/components/ui'

export const metadata = { title: 'Open shifts' }

const TZ = 'America/Chicago'
const when = (a: string, b: string) => `${new Date(a).toLocaleDateString('en-US', { timeZone: TZ, weekday: 'short', month: 'short', day: 'numeric' })} · ${new Date(a).toLocaleTimeString('en-US', { timeZone: TZ, hour: 'numeric', minute: '2-digit' })}–${new Date(b).toLocaleTimeString('en-US', { timeZone: TZ, hour: 'numeric', minute: '2-digit' })}`
const back = (t: string) => redirect(`/open-shifts?msg=${fl(t)}`)

async function ask(fd: FormData) {
  'use server'
  const { sb, me: m } = await me()
  const id = String(fd.get('id'))
  const { data: s } = await sb.from('shifts').select('starts_at,ends_at').eq('id', id).is('staff_id', null).maybeSingle()
  if (!s) back('That shift is no longer open.')
  const { data: clash } = await sb.from('shifts').select('id').eq('staff_id', m.id).lt('starts_at', s!.ends_at).gt('ends_at', s!.starts_at).limit(1)
  if (clash?.length) back('You already have a visit at that time.')
  const { error } = await sb.from('shift_requests').insert({ shift_id: id, staff_id: m.id })
  back(error ? (error.code === '23505' ? 'You already asked for this shift.' : 'Could not send your request. Try again.') : 'Request sent. A manager will review it.')
}

async function decide(fd: FormData) {
  'use server'
  const { sb, me: m } = await me()
  if (!isManager(m)) return
  const id = String(fd.get('id')), yes = fd.get('yes') === '1'
  const { data: r } = await sb.from('shift_requests').select('id,shift_id,staff_id,shifts(starts_at,ends_at,staff_id)').eq('id', id).eq('status', 'pending').maybeSingle()
  if (!r) back('That request was already handled.')
  const s = one((r as any).shifts) as { starts_at: string; ends_at: string; staff_id: string | null }
  let told = false
  if (yes) {
    if (s.staff_id) back('Someone else already has that shift.')
    const { data: clash } = await sb.from('shifts').select('id').eq('staff_id', r!.staff_id).lt('starts_at', s.ends_at).gt('ends_at', s.starts_at).limit(1)
    if (clash?.length) back('That person already has a visit at that time. Decline it or move their other visit first.')
    const { data: got, error } = await sb.from('shifts').update({ staff_id: r!.staff_id }).eq('id', r!.shift_id).is('staff_id', null).select('id')
    if (error || !got?.length) back(error?.code === '23P01' ? CLASH['23P01'] : 'Could not assign the shift. Nothing was changed.')
    // The shift is already theirs; if the request rows cannot be closed the manager is told, never shown a clean "approved".
    const closed = wrote(await sb.from('shift_requests').update({ status: 'approved' }).eq('id', id))
      && wrote(await sb.from('shift_requests').update({ status: 'declined' }).eq('shift_id', r!.shift_id).eq('status', 'pending'))
    if (!closed) back('The shift was assigned, but the request list could not be updated. Refresh the page before deciding other requests.')
    // Messages are written by the server for this agency (a manager's own session may not write them).
    told = !(await (await mine()).from('messages').insert({ staff_id: r!.staff_id, subject: 'Shift approved', body: `You got the shift on ${when(s.starts_at, s.ends_at)}.`, from_office: true })).error
  } else {
    must(await sb.from('shift_requests').update({ status: 'declined' }).eq('id', id).eq('status', 'pending').select('id'), '/open-shifts', 'The request was not declined. It may already have been handled.', { rows: true })
    told = !(await (await mine()).from('messages').insert({ staff_id: r!.staff_id, subject: 'Shift request declined', body: `The office could not give you the shift on ${when(s.starts_at, s.ends_at)}.`, from_office: true })).error
  }
  revalidatePath('/open-shifts')
  back(`${yes ? 'Approved' : 'Declined'}. ${told ? 'The person was told.' : 'The person was not told: message them from Office messages.'}`)
}

export default async function OpenShifts({ searchParams }: { searchParams: Promise<{ msg?: string; err?: string }> }) {
  const sp = await searchParams, flash = unfl(sp.msg)
  const { sb, me: m } = await me()
  const mgr = isManager(m)
  const [{ data: open }, { data: myReqs }, { data: asks }] = await Promise.all([
    sb.from('shifts').select('id,client_id,starts_at,ends_at,clients(full_name)').is('staff_id', null).gte('starts_at', new Date().toISOString()).lte('starts_at', new Date(Date.now() + 21 * 864e5).toISOString()).order('starts_at'),
    sb.from('shift_requests').select('shift_id,status').eq('staff_id', m.id),
    mgr ? sb.from('shift_requests').select('id,shifts(starts_at,ends_at,clients(full_name)),staff(full_name)').eq('status', 'pending').order('created_at') : Promise.resolve({ data: [] as any[] }),
  ])
  const my = new Map((myReqs ?? []).map((r) => [r.shift_id, r.status]))
  // Caregivers only see names of clients they already serve. Everyone sees the type of care, read for this agency only.
  const ids = [...new Set((open ?? []).map((s: any) => s.client_id).filter(Boolean))]
  const { data: kinds } = ids.length ? await (await mine()).from('clients').select('id,service_type').in('id', ids) : { data: [] as any[] }
  const svc = new Map((kinds ?? []).map((c: any) => [c.id, c.service_type as string | null]))
  return (
    <div className="stack">
      <header className="page-head"><div><h1>Open shifts</h1><p>Visits nobody has yet. Ask for one and a manager decides.</p></div>{mgr && <Link href="/coverage"><button className="ghost">Coverage tools</button></Link>}</header>
      <p className="status yellow lg" role="note">Manager approval required. Your request is reviewed by a manager.</p>
      <Flash q={sp} />
      {flash && <p role="status" className="status green lg">{flash}</p>}
      {mgr && <section className="panel"><div className="panel-head"><h2>Requests waiting</h2><span className="meta num">{(asks ?? []).length}</span></div><div className="panel-body">
        <ul className="rows">{(asks ?? []).map((a: any) => { const s: any = one(a.shifts); return <li key={a.id}><div className="row"><span className="grow">{(one(a.staff) as any)?.full_name}<span className="sub">{(one(s?.clients) as any)?.full_name} · {s && when(s.starts_at, s.ends_at)}</span></span>
          <form action={decide}><input type="hidden" name="id" value={a.id} /><input type="hidden" name="yes" value="1" /><button className="sm">Approve</button></form>
          <form action={decide}><input type="hidden" name="id" value={a.id} /><input type="hidden" name="yes" value="0" /><button className="sm ghost">Decline</button></form></div></li> })}</ul>
        {!asks?.length && <p className="empty">No requests waiting.</p>}
      </div></section>}
      <section className="panel"><div className="panel-head"><h2>Available in the next 3 weeks</h2><span className="meta num">{(open ?? []).length}</span></div><div className="panel-body">
        <ul className="rows">{(open ?? []).map((s: any) => { const st = my.get(s.id); return <li key={s.id}><div className="row"><span className="grow">{(one(s.clients) as any)?.full_name ?? `${svc.get(s.client_id) || 'Home care'} visit`}<span className="sub">{when(s.starts_at, s.ends_at)}{!(one(s.clients) as any)?.full_name && ' · Client details are shared once you are approved'}</span></span>
          {st === 'pending' ? <Status color="yellow" label="Requested" /> : st === 'declined' ? <Status color="red" label="Declined" /> : <form action={ask}><input type="hidden" name="id" value={s.id} /><button className="sm">Request this shift</button></form>}</div></li> })}</ul>
        {!open?.length && <p className="empty">No open shifts right now. New ones appear here when the office posts them.</p>}
      </div></section>
    </div>
  )
}
