import { sniff } from '@/lib/upload'
import { BackLink } from '@/components/ui'
import Link from 'next/link'
import { randomUUID } from 'node:crypto'
import { revalidatePath } from 'next/cache'
import { notFound } from 'next/navigation'
import { admin } from '@/lib/db'
import { tenant } from '@/lib/tenant'
import { WsShell } from '@/components/WsShell'
import { PrintButton } from '@/components/PrintButton'
import { saved } from '@/lib/saved'

export const metadata = { title: 'Folder' }

const STATUS: [string, string][] = [['verified', 'Verified'], ['pending', 'Pending'], ['missing', 'Missing'], ['expired', 'Expired'], ['not_assessed', 'Not assessed'], ['na', 'N/A']]
const MAX = 4 * 1024 * 1024 // Vercel's request body limit is 4.5 MB

async function guard(folder: string) {
  const t = await tenant({ paid: true })
  if (!t.canManage) throw new Error('Admins only')
  const { data: f } = await t.sb.from('org_folders').select('id').eq('id', folder).maybeSingle() // RLS: only this org's folders
  if (!f) throw new Error('Folder not found')
  return t
}
// Any change makes the folder "approval pending" again, and is written to the history.
async function touch(org: string, folder: string, who: string, what: string) {
  const a = admin()
  await saved(a.from('org_folders').update({ approved_at: null, approved_by: null }).eq('id', folder).eq('org_id', org), 'org_folders update')
  await saved(a.from('org_events').insert({ org_id: org, folder_id: folder, who, what }), 'org_events insert')
  revalidatePath(`/workspace/folders/${folder}`)
}

async function addItem(fd: FormData) {
  'use server'
  const folder = String(fd.get('folder')), { org, user } = await guard(folder)
  const title = String(fd.get('title') ?? '').trim().slice(0, 200)
  if (!title) return
  await saved(admin().from('org_items').insert({ org_id: org.id, folder_id: folder, title, responsible: String(fd.get('responsible') ?? '').trim().slice(0, 120) || null }), 'org_items insert')
  await touch(org.id, folder, user.id, `Added requirement: ${title}`)
}
async function setItem(fd: FormData) {
  'use server'
  const folder = String(fd.get('folder')), { org, user } = await guard(folder)
  const status = STATUS.find(([k]) => k === fd.get('status'))?.[0] ?? 'pending'
  const { data: it } = await admin().from('org_items').update({ status, corrective_action: String(fd.get('corrective') ?? '').trim().slice(0, 500) || null })
    .eq('id', String(fd.get('id'))).eq('org_id', org.id).eq('folder_id', folder).select('title').maybeSingle()
  if (it) await touch(org.id, folder, user.id, `${it.title}: marked ${status.replace('_', ' ')}`)
}
async function upload(fd: FormData) {
  'use server'
  const folder = String(fd.get('folder')), { org, user } = await guard(folder)
  const files = fd.getAll('files').filter((f): f is File => f instanceof File && f.size > 0).slice(0, 5)
  for (const f of files) {
    const type = f.size > MAX ? null : await sniff(f)
    if (!type) continue
    const path = `${org.id}/${folder}/${randomUUID()}-${f.name.replace(/[^\w.-]/g, '_')}`
    const { error } = await admin().storage.from('org-docs').upload(path, f, { contentType: type })
    if (error) continue
    await saved(admin().from('org_docs').insert({ org_id: org.id, folder_id: folder, name: f.name.slice(0, 200), path, size_bytes: f.size, uploaded_by: user.id }), 'org_docs insert')
    await touch(org.id, folder, user.id, `Uploaded document: ${f.name.slice(0, 120)}`)
  }
}
async function approve(fd: FormData) {
  'use server'
  const folder = String(fd.get('folder')), { org, user } = await guard(folder)
  await saved(admin().from('org_folders').update({ approved_at: new Date().toISOString(), approved_by: user.id }).eq('id', folder).eq('org_id', org.id), 'org_folders update')
  await saved(admin().from('org_events').insert({ org_id: org.id, folder_id: folder, who: user.id, what: 'Folder approved' }), 'org_events insert')
  revalidatePath(`/workspace/folders/${folder}`)
}
async function setReview(fd: FormData) {
  'use server'
  const folder = String(fd.get('folder')), { org, user } = await guard(folder)
  await saved(admin().from('org_folders').update({ responsible: String(fd.get('responsible') ?? '').trim().slice(0, 120) || null, review_due: String(fd.get('review_due') || '') || null }).eq('id', folder).eq('org_id', org.id), 'org_folders update')
  await saved(admin().from('org_events').insert({ org_id: org.id, folder_id: folder, who: user.id, what: 'Updated owner / review date' }), 'org_events insert')
  revalidatePath(`/workspace/folders/${folder}`)
}

export default async function Folder({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params
  const { sb, org, canManage } = await tenant({ paid: true })
  const { data: f } = await sb.from('org_folders').select('*').eq('id', id).maybeSingle()
  if (!f) notFound()
  const [{ data: items }, { data: docs }, { data: events }, { count }] = await Promise.all([
    sb.from('org_items').select('id,title,status,responsible,corrective_action').eq('folder_id', id).order('created_at'),
    sb.from('org_docs').select('id,name,path,size_bytes,created_at').eq('folder_id', id).order('created_at', { ascending: false }),
    sb.from('org_events').select('id,at,what').eq('folder_id', id).order('at', { ascending: false }).limit(25),
    sb.from('ai_proposals').select('id', { count: 'exact', head: true }).eq('status', 'pending'),
  ])
  const urls = new Map<string, string>()
  for (const d of docs ?? []) { const u = (await admin().storage.from('org-docs').createSignedUrl(d.path, 600)).data?.signedUrl; if (u) urls.set(d.id, u) }
  const done = (items ?? []).filter((i: any) => i.status === 'verified').length, applicable = (items ?? []).filter((i: any) => i.status !== 'na').length
  const pct = applicable ? Math.round((done / applicable) * 100) : 0
  const hid = <input type="hidden" name="folder" value={id} />
  return (
    <WsShell org={org.name} path="/workspace/folders" pending={count ?? 0}>
      <BackLink href="/workspace/folders" label="All folders" />
      <header className="row"><div className="grow"><h1>{f.name}</h1>
        <p className="muted">{pct}% verified · {f.approved_at ? `Approved ${new Date(f.approved_at).toLocaleDateString('en-US', { timeZone: 'America/Chicago' })}` : 'Approval pending'}{f.responsible ? ` · Responsible: ${f.responsible}` : ''}{f.review_due ? ` · Review by ${f.review_due}` : ''}</p></div>
        <span className="noprint row">{canManage && <form action={approve}>{hid}<button disabled={!items?.length}>Approve folder</button></form>}<PrintButton /></span></header>
      <section className="card stack"><h2>Requirements checklist</h2>
        {(items ?? []).length ? <ul className="rows">{(items ?? []).map((i: any) => <li key={i.id} className="stack" style={{ gap: 6, padding: '10px 0' }}>
          <div className="row"><strong className="grow">{i.title}</strong><span className={`pill ${i.status === 'verified' ? 'ok' : i.status === 'pending' || i.status === 'not_assessed' || i.status === 'na' ? '' : 'warn'}`}>{STATUS.find(([k]) => k === i.status)?.[1]}</span></div>
          <span className="muted">{i.responsible ? `Responsible: ${i.responsible}` : 'No owner set'}{i.corrective_action ? ` · Corrective action: ${i.corrective_action}` : ''}</span>
          {canManage && <form action={setItem} className="row noprint">{hid}<input type="hidden" name="id" value={i.id} />
            <select name="status" defaultValue={i.status} aria-label="Status">{STATUS.map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select>
            <input name="corrective" defaultValue={i.corrective_action ?? ''} placeholder="Corrective action (optional)" maxLength={500} className="grow" aria-label="Corrective action" /><button className="ghost">Save</button></form>}
        </li>)}</ul> : <p className="muted">No requirements yet. Add what this folder must contain.</p>}
        {canManage && <form action={addItem} className="row noprint">{hid}<input name="title" required maxLength={200} placeholder="New requirement" className="grow" aria-label="New requirement" /><input name="responsible" maxLength={120} placeholder="Responsible person" aria-label="Responsible person" /><button>Add</button></form>}
      </section>
      <section className="card stack"><h2>Documents</h2>
        {(docs ?? []).length ? <ul className="rows">{(docs ?? []).map((d: any) => <li key={d.id} className="row"><span className="grow">{urls.get(d.id) ? <a href={urls.get(d.id)} target="_blank" rel="noopener noreferrer">{d.name}</a> : d.name}<span className="sub">{new Date(d.created_at).toLocaleDateString('en-US', { timeZone: 'America/Chicago' })} · {Math.max(1, Math.round((d.size_bytes ?? 0) / 1024))} KB</span></span></li>)}</ul> : <p className="muted">No documents yet. Upload your own policies; nothing is generated for you.</p>}
        {canManage && <form action={upload} className="row noprint">{hid}<input type="file" name="files" multiple required accept=".pdf,.doc,.docx,.xls,.xlsx,.txt,image/*" aria-label="Documents" /><button className="ghost">Upload (up to 4 MB each)</button></form>}
      </section>
      {canManage && <section className="card noprint"><h2>Owner and review date</h2><form action={setReview} className="row">{hid}
        <input name="responsible" defaultValue={f.responsible ?? ''} placeholder="Responsible person" maxLength={120} aria-label="Responsible person" /><input type="date" name="review_due" defaultValue={f.review_due ?? ''} aria-label="Review by" /><button className="ghost">Save</button></form></section>}
      <section className="card stack"><h2>Activity history</h2>{(events ?? []).length ? <ul className="rows">{(events ?? []).map((e: any) => <li key={e.id} className="row"><span className="grow">{e.what}</span><span className="muted">{new Date(e.at).toLocaleString('en-US', { timeZone: 'America/Chicago', month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' })}</span></li>)}</ul> : <p className="muted">No activity yet.</p>}</section>
    </WsShell>
  )
}
