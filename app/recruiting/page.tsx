import { redirect } from 'next/navigation'
import { revalidatePath } from 'next/cache'
import { me, isManager, mine } from '@/lib/db'
import { must } from '@/lib/act'
import { Flash } from '@/components/Flash'

export const metadata = { title: 'Recruiting & requests' }

const STAGES = ['Applied', 'Screening', 'Interview', 'Offer', 'Onboarding', 'Cleared', 'Active']
const TONE: Record<string, string> = { requested: 'warn', uploaded: 'warn', verified: 'ok' }
const LABEL: Record<string, string> = { requested: 'Requested', uploaded: 'Uploaded, needs verification', verified: 'Verified' }

async function guard() { const { me: m } = await me(); if (!isManager(m)) redirect('/'); return (await mine()) }
async function addCandidate(fd: FormData) {
  'use server'
  const a = await guard()
  const full_name = String(fd.get('name') ?? '').trim().slice(0, 120)
  if (full_name) must(await a.from('candidates').insert({ full_name, role_title: String(fd.get('role') ?? 'Caregiver').trim().slice(0, 80) || 'Caregiver' }), '/recruiting', 'The candidate was not added.')
  revalidatePath('/recruiting')
}
async function move(fd: FormData) {
  'use server'
  const a = await guard()
  const id = String(fd.get('id')), to = Math.max(1, Math.min(7, Number(fd.get('to'))))
  must(await a.from('candidates').update({ stage: to }).eq('id', id).select('id'), '/recruiting', 'The stage was not changed.', { rows: true })
  revalidatePath('/recruiting')
}
async function addItem(fd: FormData) {
  'use server'
  const a = await guard()
  const title = String(fd.get('title') ?? '').trim().slice(0, 120)
  const due = String(fd.get('due') ?? '')
  if (title) must(await a.from('candidate_items').insert({ candidate_id: String(fd.get('id')), title, due_on: /^\d{4}-\d{2}-\d{2}$/.test(due) ? due : null }), '/recruiting', 'The item was not added.')
  revalidatePath('/recruiting')
}
async function setItem(fd: FormData) {
  'use server'
  const a = await guard()
  const status = String(fd.get('status'))
  if (['requested', 'uploaded', 'verified'].includes(status)) must(await a.from('candidate_items').update({ status }).eq('id', String(fd.get('id'))).select('id'), '/recruiting', 'The item was not updated.', { rows: true })
  revalidatePath('/recruiting')
}

export default async function Recruiting({ searchParams }: { searchParams: Promise<{ err?: string; ok?: string }> }) {
  const flashQ = await searchParams
  const { sb, me: m } = await me()
  if (!isManager(m)) redirect('/')
  const [{ data: cands }, { data: items }] = await Promise.all([
    sb.from('candidates').select('id,full_name,role_title,stage').order('created_at', { ascending: false }).order('full_name'),
    sb.from('candidate_items').select('id,candidate_id,title,status,due_on').order('created_at'),
  ])
  return (
    <div className="stack">
      <Flash q={flashQ} />
      <header className="page-head"><div><h1>Recruiting &amp; requests</h1><p>Move each candidate through the hiring steps and track the documents they owe. A person makes every stage change; nothing here ranks or screens candidates automatically.</p></div></header>
      <section className="panel"><div className="panel-head"><h2>Add a candidate</h2></div><div className="panel-body"><form action={addCandidate} className="row"><label>Name<input name="name" required maxLength={120} /></label><label>Role<input name="role" defaultValue="Caregiver (PCA)" maxLength={80} /></label><button>Add</button></form></div></section>
      <div className="cards3">{(cands ?? []).length ? (cands ?? []).map((c: any) => { const list = (items ?? []).filter((i: any) => i.candidate_id === c.id)
        return <section className="panel" key={c.id}><div className="panel-body" style={{ paddingTop: 20 }}>
          <div className="who" style={{ justifyContent: 'space-between' }}><span><b>{c.full_name}</b><small>{c.role_title}</small></span><span className="pill">{STAGES[c.stage - 1]}</span></div>
          <div className="steps" role="img" aria-label={`Step ${c.stage} of 7: ${STAGES[c.stage - 1]}`}>{STAGES.map((s, i) => <i key={s} className={i < c.stage ? 'on' : ''} />)}</div>
          {list.length ? <ul className="rows">{list.map((i: any) => <li key={i.id}><div className="row"><span className="grow">{i.title}<span className="sub">{i.due_on ? `Due ${i.due_on}` : 'No due date'}</span></span><span className={`pill ${TONE[i.status]}`}>{LABEL[i.status]}</span>
            {i.status !== 'verified' && <form action={setItem}><input type="hidden" name="id" value={i.id} /><input type="hidden" name="status" value={i.status === 'requested' ? 'uploaded' : 'verified'} /><button className="ghost sm">{i.status === 'requested' ? 'Mark received' : 'Verify'}</button></form>}</div></li>)}</ul> : <p className="muted" style={{ margin: '12px 0' }}>No open evidence or document requests.</p>}
          <form action={addItem} className="row" style={{ marginTop: 8 }}><input type="hidden" name="id" value={c.id} /><input name="title" className="grow" placeholder="Request a document" aria-label="Document to request" maxLength={120} required /><input type="date" name="due" aria-label="Due date" /><button className="ghost sm">Request</button></form>
          <div className="row" style={{ marginTop: 12, gap: 8 }}>
            {c.stage > 1 && <form action={move}><input type="hidden" name="id" value={c.id} /><input type="hidden" name="to" value={c.stage - 1} /><button className="ghost sm">← {STAGES[c.stage - 2]}</button></form>}
            {c.stage < 7 && <form action={move}><input type="hidden" name="id" value={c.id} /><input type="hidden" name="to" value={c.stage + 1} /><button className="sm">Advance to {STAGES[c.stage]} →</button></form>}
          </div>
        </div></section> }) : <p className="empty">No candidates yet.</p>}</div>
    </div>
  )
}
