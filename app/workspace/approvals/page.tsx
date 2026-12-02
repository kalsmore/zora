import { revalidatePath } from 'next/cache'
import { admin } from '@/lib/db'
import { tenant } from '@/lib/tenant'
import { WsShell } from '@/components/WsShell'
import { saved } from '@/lib/saved'

export const metadata = { title: 'AI approvals' }

async function decide(fd: FormData) {
  'use server'
  const { org, user, canManage } = await tenant({ paid: true })
  if (!canManage) throw new Error('Admins only')
  const ok = fd.get('d') === 'approve'
  const a = admin()
  const { data: p } = await a.from('ai_proposals').update({ status: ok ? 'approved' : 'rejected', decided_by: user.id, decided_at: new Date().toISOString() })
    .eq('id', String(fd.get('id'))).eq('org_id', org.id).eq('status', 'pending').select('folder_id,kind').maybeSingle()
  // The only action the AI can take tonight: once an admin approves a review, the folder counts as reviewed.
  if (ok && p?.folder_id && p.kind === 'folder_review') await saved(a.from('org_folders').update({ last_reviewed_at: new Date().toISOString() }).eq('id', p.folder_id).eq('org_id', org.id), 'org_folders update')
  revalidatePath('/workspace/approvals')
}

export default async function Approvals() {
  const { sb, org, canManage } = await tenant({ paid: true })
  const { data } = await sb.from('ai_proposals').select('id,title,detail,status,created_at,decided_at').order('created_at', { ascending: false }).limit(50)
  const pending = (data ?? []).filter((p: any) => p.status === 'pending')
  const done = (data ?? []).filter((p: any) => p.status !== 'pending')
  return (
    <WsShell org={org.name} path="/workspace/approvals" pending={pending.length}>
      <h1>AI approvals</h1>
      <p className="muted">The AI proposes; you decide. Approving a monthly review marks that folder as reviewed.</p>
      <section className="stack">{pending.length ? pending.map((p: any) => <article key={p.id} className="card stack"><h3>{p.title}</h3><p style={{ whiteSpace: 'pre-wrap' }}>{p.detail}</p>
        {canManage ? <form action={decide} className="row"><input type="hidden" name="id" value={p.id} /><button name="d" value="approve">Approve</button><button name="d" value="reject" className="ghost">Reject</button></form> : <p className="muted">An admin needs to decide this.</p>}</article>)
        : <p className="card muted">Nothing waiting. When the AI has a suggestion it will appear here.</p>}</section>
      {done.length > 0 && <section className="card stack"><h2>History</h2><ul className="rows">{done.map((p: any) => <li key={p.id} className="row"><span className="grow">{p.title}</span><span className={`pill ${p.status === 'approved' ? 'ok' : ''}`}>{p.status === 'approved' ? 'Approved' : 'Rejected'}</span></li>)}</ul></section>}
    </WsShell>
  )
}
