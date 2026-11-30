import { sniff } from '@/lib/upload'
import { revalidatePath } from 'next/cache'
import { redirect } from 'next/navigation'
import Link from 'next/link'
import { FileText } from 'lucide-react'
import { mine, me, isManager } from '@/lib/db'

export const metadata = { title: 'Company documents' }

const OK = new Set(['application/pdf', 'image/png', 'image/jpeg', 'application/vnd.openxmlformats-officedocument.wordprocessingml.document', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet', 'text/plain'])
const MAX = 4 * 1024 * 1024

async function upload(fd: FormData) {
  'use server'
  const { me: m } = await me()
  if (m.role === 'contractor') return
  const f = fd.get('file')
  const type = f instanceof File && f.size && f.size <= MAX ? await sniff(f) : null
  if (!(f instanceof File) || !type) return
  const a = (await mine())
  const path = `${m.org_id}/${crypto.randomUUID()}-${f.name.replace(/[^\w.-]+/g, '_').slice(0, 80)}`
  const up = await a.storage.from('company-docs').upload(path, Buffer.from(await f.arrayBuffer()), { contentType: type })
  if (up.error) return
  await a.from('company_documents').insert({ title: String(fd.get('title') || f.name).slice(0, 120), category: String(fd.get('category') || 'General').slice(0, 40), path, size_bytes: f.size, uploaded_by: m.id })
  revalidatePath('/documents')
}

export default async function Documents() {
  const { sb, me: m } = await me()
  if (!isManager(m)) redirect('/')
  const { data } = await sb.from('company_documents').select('id,title,category,size_bytes,created_at').order('created_at', { ascending: false }).limit(100)
  return (
    <div className="stack">
      <header className="page-head"><div><h1>Company documents</h1><p>Policies, licenses and templates. Keep client records and health information out until the privacy and security agreements are signed.</p></div></header>
      <section className="panel"><div className="panel-head"><h2>Add a document</h2><span className="meta">PDF, Word, Excel or image, up to 4 MB</span></div><div className="panel-body">
        <form action={upload} className="doc-form">
          <label>Title<input name="title" maxLength={120} /></label>
          <label>Category<select name="category"><option>General</option><option>Policies</option><option>Licensing</option><option>HR</option><option>Templates</option></select></label>
          <label>File<input type="file" name="file" required accept=".pdf,.docx,.xlsx,.png,.jpg,.jpeg,.txt" /></label>
          <button>Upload</button>
        </form>
      </div></section>
      <section className="panel"><div className="panel-body">
        <ul className="rows">{(data ?? []).map((d) => (
          <li key={d.id}><Link className="row doc-row" href={`/documents/${d.id}`}><span className="doc-ic"><FileText size={17} aria-hidden /></span><span className="grow">{d.title}<span className="sub">{new Date(d.created_at).toLocaleDateString('en-US', { timeZone: 'America/Chicago' })}{d.size_bytes ? ` · ${Math.max(1, Math.round(d.size_bytes / 1024))} KB` : ''}</span></span><span className="pill mute">{d.category}</span></Link></li>
        ))}</ul>
        {!data?.length && <p className="empty"><FileText size={18} aria-hidden /> Nothing here yet. Choose a file above and select Upload to add your first policy or license.</p>}
      </div></section>
    </div>
  )
}
