'use client'
import { useRef, useState } from 'react'
import { useRouter } from 'next/navigation'
import { UploadCloud, X, FileText, CheckCircle2, AlertCircle, Copy } from 'lucide-react'
import { signedUpload, registerUpload } from '@/app/binders/actions'

const MAX = 25 * 1024 * 1024 // Claude reads up to ~25 MB / 100 pages per file
const size = (b: number) => (b < 1048576 ? `${Math.max(1, Math.round(b / 1024))} KB` : `${(b / 1048576).toFixed(1)} MB`)
const problem = (f: File) => (!/\.pdf$/i.test(f.name) ? 'Only PDFs' : f.size > MAX ? 'Over 25 MB' : '')
type St = 'ready' | 'uploading' | 'reading' | 'done' | 'dupe' | 'error'
const LABEL: Record<St, string> = { ready: 'Ready to upload', uploading: 'Uploading…', reading: 'The AI is reading it…', done: 'Filed and reviewed', dupe: 'Already in this binder', error: 'Failed' }

// Drop zone + live per-file status, ported from the 21st.dev "File Upload Card" (plain CSS, no extra libraries).
// Files go straight to storage (no size limit from the host), then Claude reviews each one.
export function UploadCard({ title = 'Upload files', hint = 'PDF only, up to 25 MB each', hidden, children }: { title?: string; hint?: string; hidden?: Record<string, string>; children?: React.ReactNode }) {
  const [rows, setRows] = useState<{ f: File; st: St; note?: string }[]>([]), [drag, setDrag] = useState(false), [busy, setBusy] = useState(false)
  const pick = useRef<HTMLInputElement>(null), router = useRouter()
  const add = (list: FileList | File[]) => setRows((p) => [...p, ...Array.from(list).filter((f) => !p.some((r) => r.f.name === f.name && r.f.size === f.size)).map((f) => ({ f, st: 'ready' as St, note: problem(f) || undefined }))])
  const set = (i: number, st: St, note?: string) => setRows((p) => p.map((r, j) => (j === i ? { ...r, st, note } : r)))
  const todo = rows.filter((r) => !r.note && r.st === 'ready').length

  async function go(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault()
    const binder = Number(new FormData(e.currentTarget).get('binder'))
    if (!binder) return
    setBusy(true)
    let saved = 0
    for (let i = 0; i < rows.length; i++) {
      const r = rows[i]
      if (r.note || r.st !== 'ready') continue
      try {
        set(i, 'uploading')
        const s = await signedUpload(binder, r.f.name)
        if ('dupe' in s) { set(i, 'dupe'); continue }
        const body = new FormData(); body.append('cacheControl', '3600'); body.append('', r.f)
        const up = await fetch(s.url, { method: 'PUT', body, headers: { 'x-upsert': 'false' } })
        if (!up.ok) throw new Error('Upload failed')
        set(i, 'reading')
        const out = await registerUpload(binder, s.path, r.f.name)
        saved++
        set(i, 'done', out.reviewed ? undefined : 'Saved, but the AI could not read it')
      } catch (err) { set(i, 'error', (err as Error).message.slice(0, 80)) }
    }
    setBusy(false)
    if (saved) router.push(`/binders/${binder}?note=${encodeURIComponent(`Saved ${saved} file(s). The AI's findings are below.`)}`)
    else router.refresh()
  }

  return <form onSubmit={go} className="uc">
    {Object.entries(hidden ?? {}).map(([k, v]) => <input key={k} type="hidden" name={k} value={v} />)}
    <div className="uc-head"><span className="uc-ico"><UploadCloud size={22} aria-hidden /></span><div><h3>{title}</h3><p>{hint}</p></div></div>
    {children}
    <div className={`uc-drop${drag ? ' on' : ''}`} role="button" tabIndex={0} onClick={() => pick.current?.click()}
      onKeyDown={(e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); pick.current?.click() } }}
      onDragEnter={(e) => { e.preventDefault(); setDrag(true) }} onDragOver={(e) => e.preventDefault()} onDragLeave={(e) => { e.preventDefault(); setDrag(false) }}
      onDrop={(e) => { e.preventDefault(); setDrag(false); add(e.dataTransfer.files) }}>
      <UploadCloud size={30} aria-hidden /><p><b>Choose files</b> or drag &amp; drop them here</p><small>{hint}</small>
    </div>
    <input ref={pick} type="file" accept="application/pdf,.pdf" multiple hidden onChange={(e) => { add(e.target.files ?? []); e.target.value = '' }} />
    {rows.length > 0 && <ul className="uc-files">{rows.map((r, i) => <li key={r.f.name + i} className={r.st === 'error' || (r.note && r.st === 'ready') ? 'uc-bad' : ''}>
      <span className="uc-badge"><FileText size={18} aria-hidden /></span>
      <span className="uc-meta"><b>{r.f.name}</b><small>{size(r.f.size)} · {r.note && r.st !== 'done' ? r.note : LABEL[r.st]}{r.st === 'done' && r.note ? ` · ${r.note}` : ''}</small>{(r.st === 'uploading' || r.st === 'reading') && <i className="uc-bar" aria-hidden />}</span>
      {r.st === 'done' ? <CheckCircle2 size={18} className="uc-ok" aria-hidden /> : r.st === 'dupe' ? <Copy size={18} aria-hidden /> : r.st === 'error' || r.note ? <AlertCircle size={18} aria-hidden /> : null}
      {!busy && r.st !== 'done' && <button type="button" className="uc-x" aria-label={`Remove ${r.f.name}`} onClick={() => setRows((p) => p.filter((_, j) => j !== i))}><X size={16} /></button>}</li>)}</ul>}
    <button disabled={busy || !todo} aria-busy={busy}>{busy ? 'Working… large files take longer' : todo ? `Upload ${todo} file${todo > 1 ? 's' : ''} & review` : 'Choose a file first'}</button>
  </form>
}
