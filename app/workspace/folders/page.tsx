import Link from 'next/link'
import { revalidatePath } from 'next/cache'
import { admin } from '@/lib/db'
import { tenant } from '@/lib/tenant'
import { reviewOrg } from '@/lib/orgreview'
import { WsShell } from '@/components/WsShell'
import { saved } from '@/lib/saved'

export const metadata = { title: 'Folders' }

async function guard() { const t = await tenant({ paid: true }); if (!t.canManage) throw new Error('Admins only'); return t }

async function add(fd: FormData) {
  'use server'
  const { org } = await guard()
  const name = String(fd.get('name') ?? '').trim().slice(0, 120)
  if (!name) return
  await saved(admin().from('org_folders').insert({ org_id: org.id, name, body: String(fd.get('body') ?? '').slice(0, 20000) }), 'org_folders insert')
  revalidatePath('/workspace/folders')
}
async function setStatus(fd: FormData) {
  'use server'
  const { org } = await guard()
  const status = fd.get('status') === 'ready' ? 'ready' : 'draft'
  await saved(admin().from('org_folders').update({ status }).eq('id', String(fd.get('id'))).eq('org_id', org.id), 'org_folders update')
  revalidatePath('/workspace/folders')
}
async function reviewNow() {
  'use server'
  const { org } = await guard()
  await reviewOrg(org.id)
  revalidatePath('/workspace/approvals')
}

export default async function Folders() {
  const { sb, org, canManage } = await tenant({ paid: true })
  const { data: folders } = await sb.from('org_folders').select('id,name,status,last_reviewed_at,approved_at').order('created_at')
  const { count } = await sb.from('ai_proposals').select('id', { count: 'exact', head: true }).eq('status', 'pending')
  return (
    <WsShell org={org.name} path="/workspace/folders" pending={count ?? 0}>
      <h1>Folders</h1>
      <p className="muted">Add the folders your agency keeps (policies, forms, handbooks). Mark one ready and the AI reviews it every month and proposes what to change. Nothing changes without your approval.</p>
      {canManage && <form action={add} className="card stack"><h2>Add a folder</h2>
        <label>Name<input name="name" required maxLength={120} placeholder="e.g. Infection control policy" /></label>
        <label>Contents <small className="muted">(paste the policy text)</small><textarea name="body" rows={6} maxLength={20000} /></label>
        <button>Add folder</button></form>}
      <section className="card stack"><div className="row"><h2 className="grow">Your folders</h2>{canManage && <form action={reviewNow}><button className="ghost">Run AI review now</button></form>}</div>
        {(folders ?? []).length ? <ul className="rows">{(folders ?? []).map((f: any) => <li key={f.id} className="row">
          <span className="grow"><Link href={`/workspace/folders/${f.id}`}>{f.name}</Link><span className="sub">{f.approved_at ? 'Approved · ' : 'Approval pending · '}{f.last_reviewed_at ? `Last reviewed ${new Date(f.last_reviewed_at).toLocaleDateString('en-US', { timeZone: 'America/Chicago' })}` : 'Never reviewed'}</span></span>
          <span className={`pill ${f.status === 'ready' ? 'ok' : ''}`}>{f.status === 'ready' ? 'Ready' : 'Draft'}</span>
          {canManage && <form action={setStatus}><input type="hidden" name="id" value={f.id} /><input type="hidden" name="status" value={f.status === 'ready' ? 'draft' : 'ready'} /><button className="ghost">{f.status === 'ready' ? 'Back to draft' : 'Mark ready'}</button></form>}
        </li>)}</ul> : <p className="muted">No folders yet.</p>}</section>
    </WsShell>
  )
}
