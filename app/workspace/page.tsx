import Link from 'next/link'
import { tenant } from '@/lib/tenant'
import { WsShell } from '@/components/WsShell'

export const metadata = { title: 'Workspace' }

export default async function Home() {
  const { sb, org, canManage } = await tenant({ paid: true })
  const [{ data: folders }, { count: pending }] = await Promise.all([
    sb.from('org_folders').select('id,status'),
    sb.from('ai_proposals').select('id', { count: 'exact', head: true }).eq('status', 'pending'),
  ])
  const ready = (folders ?? []).filter((f: any) => f.status === 'ready').length
  const steps: [string, boolean, string][] = [
    ['Add your first folder', (folders ?? []).length > 0, '/workspace/folders'],
    ['Mark a folder ready for AI review', ready > 0, '/workspace/folders'],
    ['Review what the AI proposes', (pending ?? 0) === 0 && ready > 0, '/workspace/approvals'],
  ]
  return (
    <WsShell org={org.name} path="/workspace" pending={pending ?? 0}>
      <h1>Welcome, {org.name}</h1>
      <p className="muted">{canManage ? 'You are an admin: you decide what the AI may do.' : 'You have member access.'}</p>
      <div className="cards3">
        <div className="card"><h3>{(folders ?? []).length}</h3><p className="muted">Folders ({ready} ready)</p></div>
        <div className="card"><h3>{pending ?? 0}</h3><p className="muted">Waiting for your approval</p></div>
        <div className="card"><h3>Active</h3><p className="muted">Plan status</p></div>
      </div>
      <section className="card stack"><h2>Get started</h2><ul className="rows">{steps.map(([t, done, h]) => <li key={t}><Link className="row" href={h}><span className="grow">{t}</span><span className={`pill ${done ? 'ok' : ''}`}>{done ? 'Done' : 'To do'}</span></Link></li>)}</ul></section>
    </WsShell>
  )
}
