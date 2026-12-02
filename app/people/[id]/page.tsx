import { revalidatePath } from 'next/cache'
import { Status, BackLink } from '@/components/ui'
import { redirect } from 'next/navigation'
import { me, isManager, one } from '@/lib/db'
import { fmt } from '@/lib/readiness'

export const metadata = { title: 'Person' }

const FIELDS = [['full_name', 'Name', 'text'], ['dob', 'Date of birth', 'date'], ['phone', 'Phone', 'tel'], ['address', 'Address', 'text'], ['ma_id', 'MA / PMI number', 'text'],
  ['service_type', 'Service type', 'text'], ['start_date', 'Start date', 'date'], ['next_review_on', 'Next service-plan review', 'date']] as const

// Discharge keeps every record (care plan, visits, logs) for the retention period; it only stops new work and clears visits that have not happened.
async function setActive(fd: FormData) {
  'use server'
  const { sb, me: m } = await me()
  const id = String(fd.get('id')), on = fd.get('on') === '1'
  if (!isManager(m)) redirect(`/people/${id}?err=` + encodeURIComponent('Only managers can discharge or readmit clients.'))
  const { data, error } = await sb.from('clients').update({ active: on }).eq('id', id).select('id')
  if (error || !data?.length) redirect(`/people/${id}?err=` + encodeURIComponent("Couldn't save. Nothing was changed. Try again."))
  let note = ''
  if (!on) {
    const { data: gone } = await sb.from('shifts').delete().eq('client_id', id).gte('starts_at', new Date().toISOString()).select('id')
    if (gone?.length) note = `&cleared=${gone.length}`
  }
  revalidatePath(`/people/${id}`); revalidatePath('/people')
  redirect(`/people/${id}?${on ? 'readmitted=1' : 'discharged=1'}${note}`)
}

async function save(fd: FormData) {
  'use server'
  const { sb, me: m } = await me()
  const id = String(fd.get('id'))
  if (!isManager(m)) redirect(`/people/${id}?err=` + encodeURIComponent('Only managers can edit clients.'))
  const row = Object.fromEntries([...FIELDS.map(([k]) => k), 'care_plan'].map((k) => [k, fd.get(k) ? String(fd.get(k)) : null]))
  if (!row.full_name) redirect(`/people/${id}?err=` + encodeURIComponent('Name cannot be empty.'))
  const { data, error } = await sb.from('clients').update(row).eq('id', id).select('id')
  if (error || !data?.length) redirect(`/people/${id}?err=` + encodeURIComponent("Couldn't save. Nothing was changed. Try again."))
  revalidatePath(`/people/${id}`)
  redirect(`/people/${id}?saved=1`)
}

export default async function Client({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ err?: string; saved?: string; discharged?: string; readmitted?: string; cleared?: string }> }) {
  const { id } = await params
  const { err, saved, discharged, readmitted, cleared } = await searchParams
  const { sb, me: m } = await me()
  const { data: c } = await sb.from('clients').select('*').eq('id', id).maybeSingle()
  if (!c) redirect('/people')
  await sb.rpc('log_read', { t: 'clients', rid: id }) // HIPAA: record who opened this record
  const { data: visits } = await sb.from('time_entries').select('id,clock_in,clock_out,staff(full_name),service_notes(id,rn_reviewed_at)').eq('client_id', id).order('clock_in', { ascending: false }).limit(20)
  const mgr = isManager(m)
  const { data: tlogs } = await sb.from('tlogs').select('id,entered_at,level,summary').eq('client_id', id).order('entered_at', { ascending: false }).limit(20)
  const { data: rnv } = mgr ? await sb.from('rn_visits').select('id,visit_on,kind,next_due_on').eq('client_id', id).order('visit_on', { ascending: false }).limit(10) : { data: [] }
  return (
    <>
      <BackLink href="/people" label="Directory" />
      <header className="page-head"><div><h1>{c.full_name}</h1></div></header>
      {err && <p role="alert" className="flash bad">{err.slice(0, 200)}</p>}
      {saved && <p role="status" className="flash ok">Saved.</p>}
      {discharged && <p role="status" className="flash ok">Client discharged. Records are kept.{Number(cleared) > 0 && ` ${Number(cleared)} upcoming visit${Number(cleared) === 1 ? ' was' : 's were'} removed from the schedule.`}</p>}
      {readmitted && <p role="status" className="flash ok">Client readmitted.</p>}
      <div className="grid">
        <section className="card">
          <h2>Profile</h2>
          <form action={save}>
            <input type="hidden" name="id" value={id} />
            {FIELDS.map(([k, l, t]) => <label key={k}>{l}<input name={k} type={t} defaultValue={c[k] ?? ''} readOnly={!mgr} /></label>)}
            <p className="muted">{c.care_plan_approved_at ? <Status color="green" label={`Care plan approved ${fmt(c.care_plan_approved_at)}`} /> : c.care_plan ? <Status color="yellow" label="Care plan waiting for RN approval" /> : <Status color="red" label="No care plan yet" />} · editing the plan sends it back for approval</p>
            <label>Care plan / service plan<textarea name="care_plan" defaultValue={c.care_plan ?? ''} readOnly={!mgr} /></label>
            {mgr && <button>Save</button>}
          </form>
          {mgr && <form action={setActive} style={{ marginTop: 16, paddingTop: 16, borderTop: '1px solid var(--line)' }}>
            <input type="hidden" name="id" value={id} /><input type="hidden" name="on" value={c.active ? '0' : '1'} />
            {c.active ? <><p className="muted">Discharge when care ends. They disappear from the schedule and daily lists, and upcoming visits are removed. Everything already recorded stays on file.</p>
              <details><summary>Discharge client</summary><p>Remove {c.full_name} from active care?</p><button>Yes, discharge</button></details></> : <><p className="muted">This client is discharged and hidden from the schedule.</p><button className="ghost">Readmit client</button></>}
          </form>}
        </section>
        <section className="card">
          <h2>Zova-Logs <a href={`/tlogs/new?client=${id}`} style={{ fontSize: '.9rem', marginLeft: 8 }}>+ New</a></h2>
          <ul className="list">
            {(tlogs ?? []).map((t) => <li key={t.id}>{t.level === 'High' ? <Status color="red" label="High" /> : t.level === 'Medium' ? <Status color="yellow" label="Medium" /> : <span className="muted">Low</span>} <a href={`/tlogs/${t.id}`}>{t.summary}</a> <span className="muted">· {fmt(t.entered_at)}</span></li>)}
            {!tlogs?.length && <li className="muted">None yet.</li>}
          </ul>
          {mgr && <><h2 style={{ marginTop: '1rem' }}>RN visits</h2><ul className="list">{(rnv ?? []).map((v) => <li key={v.id}>{v.visit_on} · {v.kind}{v.next_due_on && <span className="muted"> · next due {v.next_due_on}</span>}</li>)}{!rnv?.length && <li><Status color="red" label="No RN visit on file" /></li>}</ul></>}
        </section>
        <section className="card">
          <h2>Recent visits</h2>
          <ul className="list">
            {(visits ?? []).map((v) => {
              const n = one(v.service_notes as any)
              return <li key={v.id}>{fmt(v.clock_in)} · {(v.staff as any)?.full_name} · {v.clock_out ? (n ? (n.rn_reviewed_at ? <Status color="green" label="Note reviewed" /> : <Status color="yellow" label="Note awaiting RN" />) : <Status color="red" label="No note" />) : 'in progress'}</li>
            })}
          </ul>
        </section>
      </div>
    </>
  )
}
