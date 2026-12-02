import Link from 'next/link'
import { redirect } from 'next/navigation'
import { revalidatePath } from 'next/cache'
import { me, isManager, mine } from '@/lib/db'
import { fl, unfl } from '@/lib/flash'
import { must } from '@/lib/act'

export const metadata = { title: 'Account management' }

const ACCESS: [string, string][] = [
  ['Owner', 'Everything, including the audit log and the phone briefing'],
  ['Admin', 'Everything except the audit log; can invite people and edit settings'],
  ['Office', 'Schedule, people, notes, binders, billing view'],
  ['Registered nurse', 'RN oversight, Zova-Log review, care-plan approval'],
  ['Contractor', 'Their own visits, clock in and out, notes and Zova-Logs'],
]

const ROLES = ['contractor', 'office', 'rn', 'admin']
const STEPS: [string, 'document' | 'training' | 'signature'][] = [['Signed contractor agreement', 'signature'], ['Employee handbook acknowledgment', 'signature'], ['Background study cleared', 'document'], ['TB screening result', 'document'], ['CPR and first aid card', 'document'], ['HIPAA privacy training', 'training'], ['Maltreatment reporting training', 'training']]

async function owner() {
  const x = await me()
  if (x.me.role !== 'owner' && x.me.role !== 'admin') redirect('/')
  return x
}

// Home town of a caregiver: the AI offers visits to someone from the client's town first.
async function setCity(fd: FormData) {
  'use server'
  await owner()
  must(await (await mine()).from('staff').update({ city: String(fd.get('city') ?? '').trim().slice(0, 60) || null }).eq('id', String(fd.get('id'))).select('id'), '/team', 'The city was not saved.', { rows: true })
  revalidatePath('/team')
}

// New-hire checklist: seven assigned items in the Orientation binder, due in 14 days. The agent then reminds them on its own.
async function startOnboarding(fd: FormData) {
  'use server'
  await owner()
  const id = String(fd.get('id')), a = (await mine())
  // This agency's Orientation binder; an agency without one gets it now.
  let { data: b } = await a.from('binders').select('id').ilike('title', '%orientation%').order('number').limit(1).maybeSingle()
  if (!b) {
    const { data: top } = await a.from('binders').select('number').order('number', { ascending: false }).limit(1).maybeSingle()
    const made = await a.from('binders').insert({ number: (top?.number ?? 0) + 1, title: 'Orientation & Onboarding' }).select('id').single()
    if (made.error) redirect(`/team?err=${fl('The Orientation binder could not be created, so onboarding did not start. Try again.')}`)
    b = made.data
  }
  const { data: have } = await a.from('requirements').select('title').eq('assignee_id', id) // any binder, so nothing is assigned twice
  const done = new Set((have ?? []).map((r) => r.title)), due = new Date(Date.now() + 14 * 864e5).toISOString().slice(0, 10)
  const rows = STEPS.filter(([t]) => !done.has(t)).map(([title, kind]) => ({ binder_id: b!.id, title, kind, assignee_id: id, due_on: due, label: 'yellow' }))
  if (rows.length) { const { error } = await a.from('requirements').insert(rows); if (error) redirect(`/team?err=${fl('The onboarding checklist was not saved. Try again.')}`) }
  revalidatePath('/team'); revalidatePath('/credentials')
  redirect(`/team?ok=${fl(rows.length ? `Onboarding started: ${rows.length} item${rows.length > 1 ? 's' : ''} assigned, due in 14 days.` : 'Onboarding was already started for this person.')}`)
}

export default async function Team({ searchParams }: { searchParams: Promise<{ ok?: string; err?: string }> }) {
  const sp = await searchParams, ok = unfl(sp.ok), err = unfl(sp.err)
  const { sb, me: m } = await me()
  if (!isManager(m)) redirect('/')
  const [{ data: staff }, { data: invites }] = await Promise.all([
    sb.from('staff').select('id,full_name,role,email,active').order('full_name'),
    sb.from('invites').select('email,full_name,role').order('email'),
  ])
  const canInvite = m.role === 'owner' || m.role === 'admin'
  return (
    <div className="stack">
      <header className="page-head"><div><h1>Account management</h1><p>Who can sign in, and what each role can see.</p></div>
        {canInvite && <Link href="/settings#invite-staff"><button>Invite a person</button></Link>}</header>
      {err && <p role="alert" className="err">{err}</p>}
      {ok && <p role="status" className="status green lg">{ok}</p>}
      <div className="grid">
        <section className="panel"><div className="panel-head"><h2>Team directory</h2><span className="meta num">{staff?.length ?? 0} people</span></div><div className="panel-body">
          <ul className="rows">{(staff ?? []).map((p) => <li key={p.id}><div className="row"><span className="grow">{p.full_name}<span className="sub">{p.email}</span></span><span className="muted">{p.role}{p.active ? '' : ' · inactive'}</span>{canInvite && p.role === 'contractor' && <form action={setCity} className="row"><input type="hidden" name="id" value={p.id} /><input name="city" defaultValue={(p as any).city ?? ''} placeholder="Home town" aria-label={`Home town for ${p.full_name}`} style={{ width: 120 }} /><button className="ghost sm">Save</button></form>}{canInvite && p.role !== 'owner' && <form action={startOnboarding}><input type="hidden" name="id" value={p.id} /><button className="ghost" title="Adds the 7-step new-hire checklist, due in 14 days">Start onboarding</button></form>}</div></li>)}</ul>
        </div></section>
        <section className="panel"><div className="panel-head"><h2>Invitations waiting</h2></div><div className="panel-body">
          <ul className="rows">{(invites ?? []).map((i) => <li key={i.email}><div className="row"><span className="grow">{i.full_name}<span className="sub">{i.email}</span></span><span className="muted">{i.role}</span></div></li>)}</ul>
          {!invites?.length && <p className="empty">No open invitations.</p>}
        </div></section>
      </div>
      <section className="panel"><div className="panel-head"><h2>Access by role</h2></div><div className="panel-body"><ul className="rows">
        {ACCESS.map(([r, d]) => <li key={r}><div className="row"><strong style={{ minWidth: 140 }}>{r}</strong><span className="grow muted">{d}</span></div></li>)}
      </ul></div></section>
    </div>
  )
}
