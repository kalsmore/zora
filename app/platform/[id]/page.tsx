import Link from 'next/link'
import { notFound } from 'next/navigation'
import { admin, adminFor, platformAdmin } from '@/lib/db'
import { saved } from '@/lib/saved'

export const metadata = { title: 'Agency (platform)' }

// Read-only look inside one agency. Counts and the staff list only: no client names or care details.
export default async function Agency({ params }: { params: Promise<{ id: string }> }) {
  const who = await platformAdmin()
  const { id } = await params
  const { data: org } = await admin().from('orgs').select('id,name,status,created_at,stripe_customer').eq('id', id).maybeSingle()
  if (!org) notFound()
  // The agency's own managers can see this in their audit log.
  // Fails closed: the agency is not shown unless the view was logged.
  await saved(admin().from('audit_log').insert({ actor: who.id, action: 'platform_support_view', table_name: 'orgs', row_id: id, org_id: id }), 'audit_log insert')
  const a = adminFor(id), n = (t: string) => a.from(t).select('id', { count: 'exact', head: true })
  const [staff, c, sh, bi, tl, au] = await Promise.all([
    a.from('staff').select('full_name,email,role,active').order('role'), n('clients'), n('shifts'), n('binders'), n('tlogs'),
    a.from('audit_log').select('at,action,table_name').order('at', { ascending: false }).limit(10),
  ])
  return (
    <main className="stack" style={{ maxWidth: 980, margin: '0 auto', padding: 24 }}>
      <header className="page-head"><div><h1>{org.name}</h1><p>{org.status} · joined {new Date(org.created_at).toLocaleDateString()} · <Link href="/platform">All agencies</Link></p></div></header>
      <section className="card"><p>{c.count ?? 0} clients · {sh.count ?? 0} visits · {bi.count ?? 0} binders · {tl.count ?? 0} Zova-Logs</p></section>
      <section className="card"><h2>Team</h2><ul className="rows">{(staff.data ?? []).map((s: any) => <li key={s.email} className="row"><span className="grow">{s.full_name}<span className="sub">{s.email}</span></span><span className="sub">{s.role}{s.active ? '' : ' (inactive)'}</span></li>)}</ul></section>
      <section className="card"><h2>Recent activity</h2><ul className="rows">{(au.data ?? []).map((x: any, i: number) => <li key={i} className="row"><span className="grow">{x.action} {x.table_name}</span><span className="sub">{new Date(x.at).toLocaleString()}</span></li>)}{!au.data?.length && <li className="muted">Nothing yet.</li>}</ul></section>
    </main>
  )
}
