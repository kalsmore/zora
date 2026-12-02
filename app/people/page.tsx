import ClientDirectory from '@/components/ClientDirectory'
import StaffDirectory from '@/components/StaffDirectory'
import { revalidatePath } from 'next/cache'
import { redirect } from 'next/navigation'
import { me, isManager } from '@/lib/db'
import { docStatus, status } from '@/lib/readiness'

export const metadata = { title: 'Directory' }

async function addClient(fd: FormData) {
  'use server'
  const { sb, me: m } = await me()
  if (!isManager(m)) redirect('/people?err=' + encodeURIComponent('Only managers can add clients.'))
  const v = (k: string) => (String(fd.get(k) ?? '').trim() || null)
  const full_name = v('full_name')
  if (!full_name) redirect('/people?err=' + encodeURIComponent('Enter the client name.'))
  const { data, error } = await sb.from('clients').insert({ full_name, service_type: v('service_type'), start_date: v('start_date'), next_review_on: v('next_review_on') }).select('id').single()
  if (error || !data) redirect('/people?err=' + encodeURIComponent("Couldn't add the client. Nothing was saved. Try again."))
  revalidatePath('/people')
  redirect(`/people?added=${data.id}&name=${encodeURIComponent(full_name.slice(0, 80))}`)
}

export default async function People({ searchParams }: { searchParams: Promise<{ err?: string; added?: string; name?: string }> }) {
  const { err, added, name } = await searchParams
  const { sb, me: m } = await me()
  const mgr = isManager(m)
  const [{ data: clients }, { data: staff }, { data: reqs }] = await Promise.all([
    sb.from('clients').select('id,full_name,service_type,next_review_on,active').order('full_name'),
    sb.from('staff').select('id,full_name,role,email,active').order('full_name'),
    mgr ? sb.from('requirements').select('assignee_id,label,due_on,evidence_path').not('assignee_id', 'is', null) : Promise.resolve({ data: [] }),
  ])
  const staffColor = (id: string) => {
    const mine = (reqs ?? []).filter((r) => r.assignee_id === id).map((r) => docStatus(r).color)
    if (!mine.length) return 'none'
    return mine.includes('red') ? 'red' : mine.includes('yellow') ? 'yellow' : 'green'
  }
  return (
    <>
      <header className="page-head"><div><h1>Clients &amp; contractors</h1></div></header>
      {err && <p role="alert" className="flash bad">{err.slice(0, 200)}</p>}
      {added && /^[0-9a-f-]{36}$/.test(added) && <p role="status" className="flash ok">Added {(name ?? 'client').slice(0, 80)}. <a href={`/people/${added}`}>Open the record</a></p>}
      <ClientDirectory clients={(clients ?? []).map(c => ({ ...c, review: status({ completed_on: 'x', due_on: c.next_review_on }).color }))}>
          {mgr && (
            <form action={addClient} className="row" style={{ marginTop: '1rem' }}>
              <label>Name<input name="full_name" required /></label>
              <label>Service<select name="service_type"><option>PCA</option><option>CFSS</option><option>Skilled nursing</option><option>Homemaking</option><option>Other</option></select></label>
              <label>Start<input type="date" name="start_date" /></label>
              <label>Next plan review<input type="date" name="next_review_on" /></label>
              <button>Add client</button>
            </form>
          )}
      </ClientDirectory>
      {mgr && <StaffDirectory manage={m.role === 'owner' || m.role === 'admin'} people={(staff ?? []).map(p => {
        const training = { red:'Missing or overdue', yellow:'Due soon', green:'Current', none:'No items assigned' }[staffColor(p.id)]
        return { ...p, training }
      })}/>} 
    </>
  )
}
