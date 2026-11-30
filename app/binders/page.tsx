import Link from 'next/link'
import { Status } from '@/components/ui'
import { redirect } from 'next/navigation'
import { me, isManager, snapshot, mine } from '@/lib/db'
import { UploadCard } from '@/components/UploadCard'
import { SubmitButton } from '@/components/SubmitButton'

export const metadata = { title: 'Compliance binders' }

export const maxDuration = 120

async function mgr() { const { me: m } = await me(); if (!isManager(m)) throw new Error('Managers only'); return m }

async function addBinder(fd: FormData) {
  'use server'
  await mgr()
  const title = String(fd.get('title') ?? '').trim().slice(0, 120), number = Number(fd.get('number'))
  if (!title || !Number.isInteger(number) || number < 1) redirect('/binders?err=Give%20the%20binder%20a%20number%20and%20a%20title')
  const { error } = await (await mine()).from('binders').insert({ number, title })
  redirect(error ? '/binders?err=That%20binder%20number%20already%20exists' : `/binders?ok=${encodeURIComponent(`Binder ${number} created. Use Upload on its card.`)}`)
}

export default async function Binders({ searchParams }: { searchParams: Promise<{ q?: string; state?: string; ok?: string; err?: string }> }) {
  const { sb, me: m } = await me()
  if (!isManager(m)) redirect('/')
  const { q = '', state = '', ok, err } = await searchParams
  const s = await snapshot(sb)
  const query = q.trim().toLowerCase()
  const visible = s.binders.filter(b => (!state || b.color === state) &&
    [String(b.number), b.title, ...b.reqs.map(r => r.title)].some(value => value.toLowerCase().includes(query)))
  return <div className="gr-workarea">
    <header className="work-head"><h1>Compliance binders</h1><p>{s.binders.length} binders · {s.pct}% of tracked requirements complete</p></header>
    {ok && <p role="status" className="flash ok">{ok}</p>}{err && <p role="alert" className="flash bad">{err}</p>}
    <div className="binder-actions"><details className="binder-action"><summary>Upload PDFs</summary><UploadCard title="Upload to a binder" hint="PDF only, up to 25 MB each. AI review depends on your settings.">
      <label>Binder<select name="binder" required>{s.binders.map(b => <option key={b.id} value={b.id}>Binder {b.number}: {b.title}</option>)}</select></label></UploadCard></details>
    <details className="binder-action"><summary>Add a binder</summary><form action={addBinder} className="panel-body btn-row">
      <label>Number<input type="number" name="number" min="1" defaultValue={Math.max(0, ...s.binders.map(b => b.number)) + 1} required style={{ width: 90 }}/></label>
      <label>Title<input name="title" required maxLength={120} placeholder="e.g. Infection Control"/></label><SubmitButton busy="Creating…">Create binder</SubmitButton></form></details></div>
    <form className="work-tools"><label>Find a binder<input type="search" name="q" defaultValue={q} placeholder="Number, title or requirement"/></label>
      <label>Status<select name="state" defaultValue={state}><option value="">All statuses</option><option value="red">Action needed</option><option value="yellow">Needs attention</option><option value="green">Complete</option></select></label><button>Apply</button><Link href="/binders">Reset</Link></form>
    <p className="binder-results" role="status">{visible.length} {visible.length === 1 ? 'binder' : 'binders'} shown</p>
    <div className="binder-library">{visible.map(b => {
      const complete = b.reqs.filter(r=>r.color==='green').length
      const open = b.reqs.filter(r=>r.color!=='green')
      return <article className="binder-entry" key={b.id}><header><span>Binder {b.number}</span><Status color={b.color}/></header>
        <h2><Link href={`/binders/${b.id}`}>{b.title}</Link></h2>
        <p>{complete} of {b.reqs.length} requirements complete</p>
        <progress value={complete} max={Math.max(1,b.reqs.length)} aria-label={b.title+' requirements complete'}/>
        <Link className="btn ghost" href={`/binders/${b.id}#upload`}>Upload PDFs</Link>
        {open.length>0 && <details><summary>{open.length} to review</summary><ul>{open.map(r=><li key={r.id}>{r.title}</li>)}</ul></details>}
      </article>
    })}</div>{!visible.length && <p className="empty">No binders match these filters. Try another search or <Link href="/binders">clear the filters</Link>.</p>}
  </div>
}