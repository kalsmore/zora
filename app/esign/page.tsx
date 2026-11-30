import Link from 'next/link'
import { redirect } from 'next/navigation'
import { randomUUID } from 'node:crypto'
import { esignManager, event, BUCKET } from '@/lib/esign'
import { checkPdfUpload, DISPLAY, displayStatus } from '@/lib/esign-core'
import { inspectPdf, sha256 } from '@/lib/esign-pdf'
import { fl, unfl } from '@/lib/flash'
import { fmt } from '@/lib/readiness'
import '@/components/esign/esign.css'

export const metadata = { title: 'E-signatures' }

const back = (t: string): never => redirect(`/esign?err=${fl(t)}`)

// Upload a PDF to start a draft. The original is stored once, fingerprinted, and never changed afterwards.
async function create(fd: FormData) {
  'use server'
  const { a, me } = await esignManager()
  const f = fd.get('file')
  if (!(f instanceof File) || !f.size) back('Choose a PDF to upload.')
  const file = f as File
  const bad = checkPdfUpload(file.name, file.size, new Uint8Array(await file.slice(0, 1024).arrayBuffer()))
  if (bad) back(bad)
  const bytes = new Uint8Array(await file.arrayBuffer())
  const info = await inspectPdf(bytes)
  if ('error' in info) back(info.error)
  const id = randomUUID(), path = `${me.org_id}/${id}/original.pdf`, hash = sha256(bytes)
  const title = String(fd.get('title') ?? '').trim().slice(0, 200) || file.name.replace(/\.pdf$/i, '').slice(0, 200)
  const up = await a.storage.from(BUCKET).upload(path, bytes, { contentType: 'application/pdf', upsert: false })
  if (up.error) back('The upload failed. Try again.')
  const { error } = await a.from('esign_envelopes').insert({ id, title, created_by: me.id, original_path: path, original_sha256: hash, pages: 'pages' in info ? info.pages : [] })
  if (error) { await a.storage.from(BUCKET).remove([path]); back('The document could not be saved. Try again.') }
  await event(a, id, 'created', { actor: me.id, detail: { file: file.name.slice(0, 200), sha256: hash, pages: 'pages' in info ? info.pages.length : 0 } })
  redirect(`/esign/${id}`)
}


export default async function Esign({ searchParams }: { searchParams: Promise<{ err?: string }> }) {
  const err = unfl((await searchParams).err)
  const { a } = await esignManager()
  const [{ data: envs }, { data: signers }] = await Promise.all([
    a.from('esign_envelopes').select('id,title,status,expires_at,created_at,completed_at').order('created_at', { ascending: false }).limit(200),
    a.from('esign_signers').select('envelope_id,status'),
  ])
  const of = (id: string) => (signers ?? []).filter((x) => x.envelope_id === id)
  const count = (id: string) => { const s = of(id); return `${s.filter((x) => x.status === 'signed').length} of ${s.length} signed` }
  return (
    <div className="stack">
      <header className="page-head"><div><h1>E-signatures</h1><p>Upload a PDF, place signature fields, and send it. Signers sign on a phone or computer; you download the signed copy with a full audit trail.</p></div></header>
      {err && <p role="alert" className="err">{err}</p>}
      <section className="panel"><div className="panel-head"><h2>New document</h2><span className="meta">PDF, up to 4 MB</span></div><div className="panel-body">
        <form action={create} className="row" style={{ alignItems: 'end', flexWrap: 'wrap' }}>
          <label className="grow">Title<input name="title" maxLength={200} placeholder="e.g. Client service agreement" /></label>
          <label>PDF<input type="file" name="file" accept="application/pdf,.pdf" required /></label>
          <button>Upload and place fields</button>
        </form>
      </div></section>
      <section className="panel"><div className="panel-head"><h2>Documents</h2><span className="meta num">{envs?.length ?? 0}</span></div><div className="panel-body">
        <ul className="rows">{(envs ?? []).map((e) => { const st = DISPLAY[displayStatus(e, of(e.id))]; return (
          <li key={e.id}><Link className="row" href={`/esign/${e.id}`}><span className="grow">{e.title}<span className="sub">{e.status === 'draft' ? 'Not sent yet' : count(e.id)} · created {fmt(e.created_at)}</span></span><span className={`pill ${st[1]}`}>{st[0]}</span></Link></li>) })}</ul>
        {!envs?.length && <p className="empty">No documents yet. Upload a PDF above to start.</p>}
      </div></section>
    </div>
  )
}
