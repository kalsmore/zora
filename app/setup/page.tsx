import Link from 'next/link'
import { redirect } from 'next/navigation'
import { revalidatePath } from 'next/cache'
import { me, isManager } from '@/lib/db'
import { chicagoToISO } from '@/lib/readiness'
import { fl, unfl } from '@/lib/flash'
import { sendInvite } from '@/lib/invite'
import { invitableRoles } from '@/lib/access'

export const metadata = { title: 'Set up your agency' }

const LABEL: Record<string, string> = { contractor: 'Caregiver', rn: 'Nurse (RN)', office: 'Office staff', admin: 'Admin', owner: 'Owner' }
const back = (msg: string, ok = false) => redirect(`/setup?${ok ? 'ok' : 'err'}=${fl(msg)}`)

async function mgr() {
  const x = await me()
  if (!isManager(x.me)) redirect('/')
  return x
}

async function addClient(fd: FormData) {
  'use server'
  const { sb } = await mgr()
  const full_name = String(fd.get('full_name') ?? '').trim().slice(0, 120), service_type = String(fd.get('service_type') ?? '').trim().slice(0, 80) || null
  if (!full_name) back('Enter the client’s name.')
  const { error } = await sb.from('clients').insert({ full_name, service_type })
  if (error) back('The client could not be saved. Try again.')
  revalidatePath('/setup')
  back(`${full_name} added.`, true)
}

async function addPerson(fd: FormData) {
  'use server'
  const { sb, me: m } = await mgr()
  const email = String(fd.get('email') ?? '').trim().toLowerCase(), full_name = String(fd.get('full_name') ?? '').trim().slice(0, 120), role = String(fd.get('role'))
  if (!invitableRoles(m.role).length) back('Only the owner or an admin can invite people.')
  if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email) || !full_name || !invitableRoles(m.role).includes(role)) back('Enter their name, a valid email and a role.')
  const { error } = await sb.from('invites').upsert({ email, full_name, role })
  if (error) back('The invitation could not be saved. Try again.')
  const sent = await sendInvite(email, full_name)
  revalidatePath('/setup')
  back(sent === 'sent' ? `Invitation emailed to ${email}.` : `${full_name} is invited. Ask them to sign in with ${email}.`, true)
}

async function addVisit(fd: FormData) {
  'use server'
  const { sb } = await mgr()
  const v = (k: string) => String(fd.get(k) ?? '')
  if (!v('client_id') || !v('staff_id') || !v('starts') || !v('ends') || v('ends') <= v('starts')) back('Choose a client and a person, and make the end after the start.')
  const starts_at = chicagoToISO(v('starts')), ends_at = chicagoToISO(v('ends'))
  const { error } = await sb.from('shifts').insert({ client_id: v('client_id'), staff_id: v('staff_id'), starts_at, ends_at })
  if (error) back('The visit could not be saved. Try again.')
  revalidatePath('/setup')
  back('Visit scheduled.', true)
}

export default async function Setup({ searchParams }: { searchParams: Promise<{ err?: string; ok?: string }> }) {
  const sp = await searchParams, err = unfl(sp.err), ok = unfl(sp.ok)
  const { sb, me: m } = await mgr(), roles = invitableRoles(m.role)
  const [{ data: clients }, { data: staff }, { data: invites }, { count: shifts }] = await Promise.all([
    sb.from('clients').select('id,full_name').eq('active', true).order('full_name'),
    sb.from('staff').select('id,full_name,role').eq('active', true).order('full_name'),
    sb.from('invites').select('email'),
    sb.from('shifts').select('id', { count: 'exact', head: true }),
  ])
  const done = [!!clients?.length, (staff?.length ?? 0) > 1 || !!invites?.length, !!shifts], n = done.filter(Boolean).length
  const Step = ({ i, title, hint, children }: { i: number; title: string; hint: string; children: React.ReactNode }) => (
    <section className="card" aria-labelledby={`s${i}`}>
      <h2 id={`s${i}`}>{done[i] ? '✓ ' : ''}{title}</h2><p className="muted">{hint}</p>{children}
    </section>
  )
  return (
    <div className="stack" style={{ maxWidth: 760 }}>
      <header className="page-head"><div><h1>Let’s set up your agency</h1><p>Three quick steps. You can skip any of them and come back.</p></div><span className="meta num">{n} of 3 done</span></header>
      {err && <p role="alert" className="err">{err}</p>}
      {ok && <p role="status" className="status green lg">{ok}</p>}
      <Step i={0} title="Add your first client" hint="Just a name is enough. Care plans, reviews and documents can be added later.">
        <form action={addClient} className="row"><label>Client name<input name="full_name" required maxLength={120} autoComplete="off" /></label><label>Service (optional)<input name="service_type" maxLength={80} placeholder="e.g. Personal care" /></label><button>Add client</button></form>
        {!!clients?.length && <p className="muted">Added: {clients.map((c) => c.full_name).join(', ')}</p>}
      </Step>
      <Step i={1} title="Invite your team" hint="Caregivers, nurses and office staff get an email and sign in with it. Add as many as you like, one at a time.">
        {roles.length ? <form action={addPerson} className="row"><label>Name<input name="full_name" required maxLength={120} autoComplete="off" /></label><label>Email<input type="email" name="email" required autoComplete="off" /></label>
          <label>Role<select name="role" defaultValue="contractor">{roles.map((r) => <option key={r} value={r}>{LABEL[r]}</option>)}</select></label><button>Send invitation</button></form>
          : <p className="muted">Only the owner or an admin can invite people. Ask them to add your team.</p>}
        {!!invites?.length && <p className="muted">{invites.length} invitation{invites.length > 1 ? 's' : ''} waiting.{roles.length > 0 && <> Manage them under <Link href="/settings#invite-staff">Settings</Link>.</>}</p>}
      </Step>
      <Step i={2} title="Schedule a first visit" hint="Pick a client and a person. You can repeat visits weekly from the Schedule page.">
        {clients?.length && staff?.length ? (
          <form action={addVisit} className="row"><label>Client<select name="client_id" required>{clients.map((c) => <option key={c.id} value={c.id}>{c.full_name}</option>)}</select></label>
            <label>Person<select name="staff_id" required>{staff.map((s) => <option key={s.id} value={s.id}>{s.full_name}</option>)}</select></label>
            <label>Start<input type="datetime-local" name="starts" required /></label><label>End<input type="datetime-local" name="ends" required /></label><button>Schedule visit</button></form>
        ) : <p className="empty">Add a client first, then you can schedule.</p>}
      </Step>
      <p><Link href="/"><button className="big">{n === 3 ? 'Go to your dashboard' : 'Skip for now'}</button></Link></p>
    </div>
  )
}
