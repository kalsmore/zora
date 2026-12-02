import { sniff } from '@/lib/upload'
import { BackLink } from '@/components/ui'
import Link from 'next/link'
import { Status } from '@/components/ui'
import { randomUUID } from 'node:crypto'
import { revalidatePath } from 'next/cache'
import { redirect } from 'next/navigation'
import { me, isManager, mine, myOrg } from '@/lib/db'
import { fl, unfl } from '@/lib/flash'
import { logErr } from '@/lib/redact'
import { UploadCard } from '@/components/UploadCard'
import { PrintButton } from '@/components/PrintButton'
import { day, docStatus, nextDue, worst, type Color } from '@/lib/readiness'
import { saved } from '@/lib/saved'

export const metadata = { title: 'Binder' }

const MAX = 25 * 1024 * 1024
const v = (fd: FormData, k: string) => (fd.get(k) ? String(fd.get(k)).trim() || null : null)

async function mgr() {
  const x = await me()
  if (!isManager(x.me)) redirect('/')
  return x
}

// Problems go back to the page as a signed message instead of the crash page.
const tell = (binder: string, msg: string): never => redirect(`/binders/${binder}?note=${fl(msg)}`)

async function store(sb: Awaited<ReturnType<typeof me>>['sb'], binder: string, f: File) {
  if (f.size > MAX) tell(binder, `${f.name} is over 25 MB. Nothing more was uploaded.`)
  const type = await sniff(f)
  if (!type) tell(binder, `${f.name} is not a PDF, Word, Excel or image file. Nothing more was uploaded.`)
  const path = `${await myOrg()}/${binder}/${randomUUID()}-${f.name.replace(/[^\w.-]/g, '_')}`
  const { error } = await sb.storage.from('evidence').upload(path, f, { contentType: type! })
  if (error) tell(binder, `${f.name} could not be uploaded. Try again.`)
  return path
}

// A stored file whose record was not saved would sit in storage with nothing pointing to it (and may hold health information).
async function drop(sb: Awaited<ReturnType<typeof me>>['sb'], path: string) {
  const { error } = await sb.storage.from('evidence').remove([path])
  if (error) logErr('evidence cleanup', error)
}

// Upload one or many documents; each becomes an item waiting for your label.
async function upload(fd: FormData) {
  'use server'
  const { sb } = await mgr()
  const binder = String(fd.get('binder'))
  const files = fd.getAll('files').filter((f): f is File => f instanceof File && f.size > 0).slice(0, 20)
  for (const f of files) {
    const path = await store(sb, binder, f)
    const { error } = await sb.from('requirements').insert({
      binder_id: Number(binder), title: files.length === 1 && v(fd, 'title') ? v(fd, 'title') : f.name.replace(/\.[^.]+$/, ''),
      kind: v(fd, 'kind') ?? 'document', label: 'yellow', evidence_path: path,
      frequency_months: v(fd, 'frequency') ? Number(v(fd, 'frequency')) : null, due_on: v(fd, 'due_on'),
    })
    if (error) { await drop(sb, path); tell(binder, `${f.name} could not be saved to the binder. Try again.`) }
  }
  revalidatePath(`/binders/${binder}`)
  if (files.length) tell(binder, `${files.length} document${files.length > 1 ? 's' : ''} added. Label each one when you have checked it.`)
}

// A required item with no file yet (shows red until uploaded and labeled).
async function addSlot(fd: FormData) {
  'use server'
  const { sb } = await mgr()
  await saved(sb.from('requirements').insert({
    binder_id: Number(fd.get('binder')), title: v(fd, 'title'), kind: v(fd, 'kind') ?? 'document', label: 'red',
    assignee_id: v(fd, 'assignee_id'), frequency_months: v(fd, 'frequency') ? Number(v(fd, 'frequency')) : null, due_on: v(fd, 'due_on'),
  }), 'requirements insert')
  revalidatePath(`/binders/${fd.get('binder')}`)
}

async function setLabel(fd: FormData) {
  'use server'
  const { sb, me: m } = await mgr()
  const id = String(fd.get('id')), label = String(fd.get('label')) as Color
  const { data: r } = await sb.from('requirements').select('frequency_months,due_on').eq('id', id).single()
  const today = day(new Date())
  await saved(sb.from('requirements').update(label === 'green'
    ? { label, completed_on: today, completed_by: m.id, due_on: r?.frequency_months ? nextDue(r.frequency_months) : r?.due_on }
    : { label }).eq('id', id), 'requirements update')
  revalidatePath(`/binders/${fd.get('binder')}`)
}

async function replace(fd: FormData) {
  'use server'
  const { sb } = await mgr()
  const f = fd.get('file')
  if (!(f instanceof File) || !f.size) return
  const binder = String(fd.get('binder'))
  const path = await store(sb, binder, f)
  const { error } = await sb.from('requirements').update({ evidence_path: path, label: 'yellow' }).eq('id', String(fd.get('id')))
  if (error) { await drop(sb, path); tell(binder, 'The new file could not be saved to this item. Try again.') }
  revalidatePath(`/binders/${binder}`)
  tell(binder, 'File replaced. Label it when you have checked it.')
}

async function setDue(fd: FormData) {
  'use server'
  const { sb } = await mgr()
  await saved(sb.from('requirements').update({ due_on: v(fd, 'due_on'), frequency_months: v(fd, 'frequency') ? Number(v(fd, 'frequency')) : null }).eq('id', String(fd.get('id'))), 'requirements update')
  revalidatePath(`/binders/${fd.get('binder')}`)
}

async function remove(fd: FormData) {
  'use server'
  const { sb } = await mgr()
  await saved(sb.from('requirements').delete().eq('id', String(fd.get('id'))), 'requirements delete')
  redirect(`/binders/${fd.get('binder')}`)
}

async function approveBinder(fd: FormData) {
  'use server'
  const { sb, me: m } = await mgr()
  if (m.role !== 'owner' && m.role !== 'admin') return
  await saved(sb.from('binders').update({ approved_at: new Date().toISOString(), approved_by: m.id }).eq('id', Number(fd.get('binder'))), 'binders update')
  revalidatePath(`/binders/${fd.get('binder')}`)
}

const LABELS: [Color, string][] = [['green', 'Ready'], ['yellow', 'Needs attention'], ['red', 'Missing']]

export const maxDuration = 120

export default async function Binder({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ doc?: string; reviewed?: string; note?: string; saved?: string }> }) {
  const { id } = await params
  const { doc, reviewed, note: rawNote, saved } = await searchParams, nSaved = Math.min(Number(saved) || 0, 100)
  const note = unfl(rawNote) ?? (nSaved > 0 ? `Saved ${nSaved} file${nSaved > 1 ? 's' : ''}. The AI's findings are below.` : undefined)
  const { sb } = await mgr()
  const [{ data: b }, { data: reqs }, { data: staff }] = await Promise.all([
    sb.from('binders').select('*').eq('id', id).single(),
    sb.from('requirements').select('*, assignee:staff!assignee_id(full_name)').eq('binder_id', id).order('title'),
    sb.from('staff').select('id,full_name').eq('active', true).order('full_name'),
  ])
  if (!b) redirect('/binders')
  const rows = (reqs ?? []).map((r) => ({ ...r, st: docStatus(r) as { color: Color; label: string } }))
  const color = worst(rows.map((r) => r.st.color))
  const ready = rows.filter((r) => r.st.color === 'green').length
  const open = rows.find((r) => r.id === doc)
  const url = open?.evidence_path ? (await sb.storage.from('evidence').createSignedUrl(open.evidence_path, 600)).data?.signedUrl : null
  const { data: revs } = rows.length ? await (await mine()).from('agent_proposals').select('title,detail,status,result,at,payload').eq('kind', 'binder_review').in('payload->>requirement_id', rows.map((r) => String(r.id))).order('at', { ascending: false }).limit(10) : { data: [] }
  const hidden = (rid: string) => <><input type="hidden" name="id" value={rid} /><input type="hidden" name="binder" value={id} /></>

  return (
    <>
      <BackLink href="/binders" label="All binders" />
      <header className="page-head"><div><h1>Binder {b.number}: {b.title}</h1></div></header>
      <p className="muted" style={{ marginTop: -14, marginBottom: 20 }}><Status color={color} /> · {ready} of {rows.length} ready · {b.approved_at ? `Approved ${new Date(b.approved_at).toLocaleDateString('en-US', { timeZone: 'America/Chicago' })}` : 'Approval pending'}</p>
      <div className="row noprint" style={{ marginBottom: 16 }}><form action={approveBinder}><input type="hidden" name="binder" value={id} /><button>Approve binder</button></form><PrintButton /></div>

      {note && <p role="status" className="flash ok">{note}</p>}
      {reviewed && !revs?.length && <p role="status" className="muted">Saved. The AI is not set up to read PDFs yet, so no review ran.</p>}
      {!!revs?.length && <section className="card" style={{ marginBottom: '1rem' }}><h2>AI review</h2>
        {revs.map((r: any, i: number) => <div key={i} style={{ marginTop: i ? '.75rem' : 0 }}><strong>{String(r.title).replace(/^Binder \d+: /, '')}</strong>
          <p className="muted" style={{ whiteSpace: 'pre-line', margin: '.25rem 0' }}>{r.detail}</p>
          <p className="muted" style={{ margin: 0 }}>{r.status === 'pending' ? 'Waiting for your approval on the AI agent page.' : r.result ? String(r.result).replace(/^Auto: /, 'Done automatically: ') : 'Handled.'}</p></div>)}</section>}
      {open && (
        <section className="card" style={{ marginBottom: '1rem' }}>
          <div style={{ display: 'flex', gap: '.75rem', alignItems: 'center', flexWrap: 'wrap' }}>
            <h2 style={{ margin: 0, flex: 1 }}>{open.title} <Status color={open.st.color as Color} label={open.st.label} /></h2>
            {LABELS.map(([c, l]) => (
              <form key={c} action={setLabel}>{hidden(open.id)}<input type="hidden" name="label" value={c} />
                <button className={open.label === c ? '' : 'ghost'} aria-pressed={open.label === c}><i className={`dotc ${c}`} />{l}</button></form>
            ))}
            <Link href={`/binders/${id}`}>Close</Link>
          </div>
          {url ? (/\.pdf$/i.test(open.evidence_path!) ? <iframe src={url} title={open.title} className="viewer" />
            : /\.(png|jpe?g|gif|webp)$/i.test(open.evidence_path!) ? <img src={url} alt={open.title} style={{ maxWidth: '100%', marginTop: '1rem' }} />
            : <p><a href={url} target="_blank" rel="noopener noreferrer">Download {open.title}</a></p>)
            : <p className="muted">No file uploaded yet.</p>}
          <div className="row" style={{ marginTop: '.75rem', gap: '1.5rem' }}>
            <form action={replace} className="row">{hidden(open.id)}<label>{url ? 'Replace file' : 'Upload file'}<input type="file" name="file" accept=".pdf,.doc,.docx,image/*" required /></label><button className="ghost">Upload</button></form>
            <form action={setDue} className="row">{hidden(open.id)}
              <label>Due date<input type="date" name="due_on" defaultValue={open.due_on ?? ''} /></label>
              <label>Repeats every (months)<input type="number" name="frequency" min="1" defaultValue={open.frequency_months ?? ''} style={{ width: 90 }} /></label>
              <button className="ghost">Save dates</button></form>
            <form action={remove}>{hidden(open.id)}<button className="ghost danger">Delete item</button></form>
          </div>
        </section>
      )}

      <div className="table-wrap"><table>
        <thead><tr><th>Status</th><th>Document</th><th>For</th><th>Ready since</th><th>Due</th><th></th></tr></thead>
        <tbody>
          {rows.map((r) => (
            <tr key={r.id} style={r.id === doc ? { background: 'var(--accent-soft)' } : undefined}>
              <td><Status color={r.st.color as Color} label={r.st.label} /></td>
              <td><Link href={`/binders/${id}?doc=${r.id}`}>{r.title}</Link><br /><span className="muted">{r.kind}{r.frequency_months ? ` · every ${r.frequency_months} mo` : ''}{r.evidence_path ? ' · 📄 file' : ' · no file'}</span></td>
              <td>{(r.assignee as any)?.full_name ?? 'Company'}</td>
              <td>{r.label === 'green' ? r.completed_on : '—'}</td>
              <td>{r.due_on ?? '—'}</td>
              <td><Link href={`/binders/${id}?doc=${r.id}`}><button className="ghost">{r.evidence_path ? 'View & label' : 'Upload'}</button></Link></td>
            </tr>
          ))}
          {!rows.length && <tr><td colSpan={6} className="muted">Nothing in this binder yet. Upload your documents below.</td></tr>}
        </tbody>
      </table></div>

      <div className="grid" style={{ marginTop: '1rem' }}>
        <section id="upload"><UploadCard title="Upload documents" hint="PDF only, up to 25 MB each. The AI reads each one right away." hidden={{ binder: id }} /></section>
        <section className="card">
          <h2>Add a required item without a file</h2>
          <p className="muted">Shows “Missing” until someone uploads it, for example a contractor's training certificate.</p>
          <form action={addSlot} className="row">
            <input type="hidden" name="binder" value={id} />
            <label>Title<input name="title" required /></label>
            <label>Type<select name="kind">{['document', 'policy', 'signature', 'training', 'review'].map((k) => <option key={k}>{k}</option>)}</select></label>
            <label>For person<select name="assignee_id"><option value="">Company</option>{(staff ?? []).map((s) => <option key={s.id} value={s.id}>{s.full_name}</option>)}</select></label>
            <label>Due date<input name="due_on" type="date" /></label>
            <label>Repeats (months)<input name="frequency" type="number" min="1" style={{ width: 90 }} /></label>
            <button>Add</button>
          </form>
        </section>
      </div>
    </>
  )
}
