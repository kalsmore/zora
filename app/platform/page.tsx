import Link from 'next/link'
import { revalidatePath } from 'next/cache'
import { admin, adminFor, ICC_ORG, platformAdmin } from '@/lib/db'
import { aiKilled } from '@/lib/aikill'
import { saved } from '@/lib/saved'

export const metadata = { title: 'Platform' }

async function setKill(fd: FormData) {
  'use server'
  const who = await platformAdmin() // live admin row AND second step, re-checked here: the page check does not cover actions
  const on = fd.get('on') === '1'
  const a = admin()
  await saved(a.from('platform_flags').upsert({ key: 'ai_kill', value: on ? 'on' : 'off', updated_at: new Date().toISOString(), updated_by: who.id }), 'platform_flags upsert')
  await saved(a.from('audit_log').insert({ actor: who.id, action: on ? 'platform_ai_kill_on' : 'platform_ai_kill_off', table_name: 'platform_flags', row_id: 'ai_kill', org_id: ICC_ORG }), 'audit_log insert')
  revalidatePath('/platform')
}

// ZovaVera's own page: every agency, whether they pay, and how much they use. Platform admins only.
export default async function Platform() {
  await platformAdmin()
  const killed = await aiKilled()
  const { data: errors } = await admin().from('platform_errors').select('id,at,path,message,digest').order('at', { ascending: false }).limit(20) // platform-wide, MFA-gated
  const { data: orgs } = await admin().from('orgs').select('id,name,status,created_at').order('created_at', { ascending: true })
  const rows = await Promise.all((orgs ?? []).map(async (o) => {
    const a = adminFor(o.id), n = (t: string) => a.from(t).select('id', { count: 'exact', head: true })
    const [c, s, v, { data: own }] = await Promise.all([n('clients'), n('staff'), n('shifts'), a.from('staff').select('email').eq('role', 'owner').limit(1)])
    return { ...o, clients: c.count ?? 0, staff: s.count ?? 0, shifts: v.count ?? 0, owner: own?.[0]?.email ?? '' }
  }))
  return (
    <main className="stack" style={{ maxWidth: 980, margin: '0 auto', padding: 24 }}>
      <header className="page-head"><div><h1>Platform</h1><p>{rows.length} agencies, {rows.filter((r) => r.status === 'active').length} active.</p></div>
        <form action="/auth/logout" method="post"><button className="muted link">Sign out</button></form></header>
      <section className="card row"><span className="grow"><b>AI {killed ? 'is OFF for every agency' : 'is on'}</b><span className="sub">{killed ? 'No AI text, no document scans, no automatic actions. People can still approve and do everything by hand.' : 'The switch stops all AI calls and automatic AI actions at once.'}</span></span>
        <form action={setKill}><input type="hidden" name="on" value={killed ? '0' : '1'} /><button className={killed ? '' : 'ghost'}>{killed ? 'Turn AI back on' : 'Turn AI off'}</button></form></section>
      <section className="card"><ul className="rows">{rows.map((o) => (
        <li key={o.id} className="row"><Link className="grow" href={`/platform/${o.id}`}>{o.name}<span className="sub">{o.owner || 'no owner'} · joined {new Date(o.created_at).toLocaleDateString()}</span></Link>
          <span className="sub">{o.clients} clients · {o.staff} staff · {o.shifts} visits</span><span className={`pill ${o.status === 'active' ? 'green' : ''}`}>{o.status}</span></li>))}
        {!rows.length && <li className="muted">No agencies yet.</li>}</ul></section>
      <section className="card"><h2>Recent server errors</h2><p className="muted">Platform-wide, redacted (no names, addresses or document text). Newest first.</p>
        <ul className="rows">{(errors ?? []).map((e) => <li key={e.id} className="row"><span className="grow"><code>{e.path}</code><span className="sub">{e.message}</span></span><span className="sub">{new Date(e.at).toLocaleString('en-US', { timeZone: 'America/Chicago' })}{e.digest ? ` · ${e.digest}` : ''}</span></li>)}
        {!errors?.length && <li className="muted">No errors recorded.</li>}</ul></section>
    </main>
  )
}
